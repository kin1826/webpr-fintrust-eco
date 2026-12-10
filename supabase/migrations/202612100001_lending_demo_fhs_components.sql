BEGIN;
SET LOCAL ROLE fintrust_migrator;

ALTER TABLE fintrust.fhs_assessments
  ADD COLUMN cash_flow_score smallint CHECK (cash_flow_score BETWEEN 0 AND 100),
  ADD COLUMN repayment_capacity_score smallint CHECK (repayment_capacity_score BETWEEN 0 AND 100),
  ADD CONSTRAINT fhs_component_total_matches CHECK (
    (cash_flow_score IS NULL AND repayment_capacity_score IS NULL)
    OR (model_version='FHS-DEMO-5-V1' AND readiness='READY'
        AND cash_flow_score IS NOT NULL AND repayment_capacity_score IS NOT NULL
        AND score=(7*cash_flow_score+3*repayment_capacity_score+5)/10)
  );

-- Only reconstruct from the pinned v0.4 input if the two components reproduce
-- the stored total. Historical application decisions and scores remain intact.
WITH inputs AS (
  SELECT f.id, f.score,
    CASE WHEN s.synthetic_inputs->>'monthlyIncomeVnd' ~ '^(0|[1-9][0-9]{0,19})$'
      THEN (s.synthetic_inputs->>'monthlyIncomeVnd')::numeric END AS income,
    CASE WHEN s.synthetic_inputs->>'monthlyEssentialExpenseVnd' ~ '^(0|[1-9][0-9]{0,19})$'
      THEN (s.synthetic_inputs->>'monthlyEssentialExpenseVnd')::numeric END AS essentials,
    CASE WHEN s.synthetic_inputs->>'outstandingDebtVnd' ~ '^(0|[1-9][0-9]{0,19})$'
      THEN (s.synthetic_inputs->>'outstandingDebtVnd')::numeric END AS debt,
    CASE WHEN s.synthetic_inputs->>'remainingDebtMonths' ~ '^(0|[1-9][0-9]{0,9})$'
      THEN (s.synthetic_inputs->>'remainingDebtMonths')::numeric END AS months,
    s.synthetic_inputs->'hasDebt' AS has_debt
  FROM fintrust.fhs_assessments f
  JOIN fintrust.financial_snapshots s ON (s.id,s.borrower_id)=(f.snapshot_id,f.borrower_id)
  WHERE f.model_version='FHS-DEMO-5-V1' AND f.readiness='READY'
    AND s.synthetic_inputs->>'source'='FINTRUST_SYNTHETIC_VN'
), payments AS (
  SELECT id, score, income, essentials,
    CASE WHEN has_debt='true'::jsonb THEN div(debt+months-1, NULLIF(months,0)) ELSE 0 END AS payment
  FROM inputs
  WHERE income BETWEEN 1 AND 18446744073709551615
    AND essentials BETWEEN 0 AND 18446744073709551615
    AND debt BETWEEN 0 AND 18446744073709551615 AND months BETWEEN 0 AND 4294967295
    AND ((has_debt='true'::jsonb AND debt>0 AND months>0)
      OR (has_debt='false'::jsonb AND debt=0 AND months=0))
), components AS (
  SELECT id, score,
    least(100, greatest(0, div(200*(income-essentials-payment), NULLIF(income,0))))::smallint AS cash,
    greatest(0, 100-div(200*payment, NULLIF(income,0)))::smallint AS capacity
  FROM payments
)
UPDATE fintrust.fhs_assessments f
SET cash_flow_score=c.cash, repayment_capacity_score=c.capacity
FROM components c
WHERE f.id=c.id AND c.score=(7*c.cash+3*c.capacity+5)/10;

COMMIT;
