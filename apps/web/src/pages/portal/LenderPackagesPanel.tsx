import { useBackgroundRefresh, usePageScroll, usePageSnapshot } from '../../hooks/usePageSnapshot';
import { usePackageWizardDraft } from '../../hooks/usePackageWizardDraft';
import './loan-package-wizard.css';
import { useCallback, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  EyeOff,
  ExternalLink,
  CalendarDays,
  Coins,
  FileText,
  HeartPulse,
  Percent,
  Save,
  Tag,
  Gauge,
  History,
  Layers,
  Package,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { Badge } from '../../components/StatusBadge';
import { useToast } from '../../context/ToastContext';
import { v2Phase04Client } from '../../services/v2Phase04Client';
import type {
  V2DisbursementMode,
  V2FtsFloorSuggestion,
  V2ManagedPackageVersion,
  V2PackagePolicy,
  V2PackagePolicyRules,
  V2PackageVersionInput,
  V2PublicPackage,
  V2RepaymentMethod,
} from '../../types/v2Phase04';
import {
  formatMinFtsLabel,
  getFtsBand,
  getFloorSourceLabel,
} from '../../utils/ftsFloor';
import { formatVnd } from '../../utils/format';

function parseDtiLimit(value: string) {
  const normalized = value.trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(normalized)) return null;
  const bps = Math.round(Number(normalized) * 100);
  return bps <= 10_000 ? bps : null;
}

const POLICY_VERSION = 'LENDING-DEMO-POLICY-1';

const REPAYMENT_LABELS: Record<V2RepaymentMethod, string> = {
  AMORTIZED_FIXED: 'Trả góp đều hàng tháng',
  EQUAL_PRINCIPAL: 'Trả gốc đều, lãi giảm dần',
};

const WIZARD_STEPS = [
  { id: 1, title: 'Thông tin gói', short: 'Thông tin' },
  { id: 2, title: 'Kỳ vọng & Quy tắc', short: 'Kỳ vọng' },
  { id: 3, title: 'Điểm sàn FTS', short: 'Điểm sàn' },
  { id: 4, title: 'Chế độ giải ngân', short: 'Giải ngân' },
  { id: 5, title: 'Xác nhận & Công bố', short: 'Xác nhận' },
] as const;

type WizardStepId = (typeof WIZARD_STEPS)[number]['id'];
type FloorMode = 'MANUAL' | 'AI';

interface FloorConfirmationState {
  confirmed: boolean;
  paramsKey: string;
  minFtsValue: string;
}

function parseOptionalInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? Math.round(n) : null;
}

export function LenderPackagesPanel() {
  const { packageId } = useParams();
  return <LenderPackageWizard key={packageId ?? 'new'} routePackageId={packageId} />;
}

function LenderPackageWizard({ routePackageId }: { routePackageId?: string }) {
  const { pushToast } = useToast();

  const [cached, setVersions] = usePageSnapshot<V2ManagedPackageVersion[] | null>('lender-packages', null);
  const versions = cached ?? [];
  usePageScroll('lender-packages', cached !== null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  // Wizard navigation & editing state
  const [step, setStep] = useState<WizardStepId>(1);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [targetPackageId, setTargetPackageId] = useState<string>(
    routePackageId ?? '',
  );

  // Step 1 — Thông tin gói
  const [name, setName] = useState('');
  const [productType, setProductType] = useState('');
  const [minAmountVnd, setMinAmountVnd] = useState('20000000');
  const [maxAmountVnd, setMaxAmountVnd] = useState('300000000');
  const [minTermMonths, setMinTermMonths] = useState('6');
  const [maxTermMonths, setMaxTermMonths] = useState('36');
  const [annualInterestPct, setAnnualInterestPct] = useState('11.5');
  const [repaymentMethod, setRepaymentMethod] =
    useState<V2RepaymentMethod>('AMORTIZED_FIXED');
  const [conditions, setConditions] = useState('');

  // Step 2 — Kỳ vọng & Quy tắc
  const [expectations, setExpectations] = useState('');
  const [minCashFlowInput, setMinCashFlowInput] = useState('');
  const [minRepaymentCapacityInput, setMinRepaymentCapacityInput] =
    useState('');
  const [maxMonthlyObligationInput, setMaxMonthlyObligationInput] =
    useState('');
  const [maxProjectedDtiInput, setMaxProjectedDtiInput] = useState('');
  const [maxActiveOverdueDaysInput, setMaxActiveOverdueDaysInput] =
    useState('0');
  const [maxLateInstallmentsInput, setMaxLateInstallmentsInput] =
    useState('1');

  // Step 3 — Điểm sàn FTS
  const [floorMode, setFloorMode] = useState<FloorMode>('MANUAL');
  const [showFormulaPanel, setShowFormulaPanel] = useState(false);
  const [minFtsInput, setMinFtsInput] = useState('');
  const [suggestion, setSuggestion] = useState<V2FtsFloorSuggestion | null>(
    null,
  );
  const [suggestionParamsKey, setSuggestionParamsKey] = useState<string | null>(
    null,
  );
  const [suggesting, setSuggesting] = useState(false);
  const [suggestionError, setSuggestionError] = useState('');
  const [confirmationState, setConfirmationState] =
    useState<FloorConfirmationState | null>(null);

  // Step 4 — Giải ngân
  const [disbursementMode, setDisbursementMode] =
    useState<V2DisbursementMode>('MANUAL');
  const [autoDelegationAccepted, setAutoDelegationAccepted] = useState(false);
  const [showAutoConsentModal, setShowAutoConsentModal] = useState(false);

  // Step 5 — Xác nhận cuối
  const [policyAccepted, setPolicyAccepted] = useState(false);

  // Submission / publish / hide / policy inspection state
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [hidingId, setHidingId] = useState<string | null>(null);
  const [lastPublished, setLastPublished] = useState<V2PublicPackage | null>(
    null,
  );
  const [publishError, setPublishError] = useState('');
  const [inspectedPolicy, setInspectedPolicy] =
    useState<V2PackagePolicy | null>(null);
  const [policyLoadingId, setPolicyLoadingId] = useState<string | null>(null);

  const createIdemRef = useRef<{ fingerprint: string; key: string } | null>(
    null,
  );


  const draftFields = {
    step, editingDraftId, targetPackageId, name, productType, minAmountVnd, maxAmountVnd, minTermMonths,
    maxTermMonths, annualInterestPct, repaymentMethod, conditions, expectations, minCashFlowInput,
    minRepaymentCapacityInput, maxMonthlyObligationInput, maxProjectedDtiInput, maxActiveOverdueDaysInput, maxLateInstallmentsInput,
    floorMode, minFtsInput, suggestion, suggestionParamsKey, confirmationState, disbursementMode, autoDelegationAccepted,
  };
  const wizardDraft = usePackageWizardDraft(routePackageId ?? 'new', draftFields, (saved) => {
    if (!WIZARD_STEPS.some(({ id }) => id === saved.step) || typeof saved.name !== 'string') return;
    setStep(saved.step);
    setEditingDraftId(saved.editingDraftId);
    setTargetPackageId(saved.targetPackageId);
    setName(saved.name);
    setProductType(saved.productType);
    setMinAmountVnd(saved.minAmountVnd);
    setMaxAmountVnd(saved.maxAmountVnd);
    setMinTermMonths(saved.minTermMonths);
    setMaxTermMonths(saved.maxTermMonths);
    setAnnualInterestPct(saved.annualInterestPct);
    setRepaymentMethod(saved.repaymentMethod);
    setConditions(saved.conditions);
    setExpectations(saved.expectations);
    setMinCashFlowInput(saved.minCashFlowInput);
    setMinRepaymentCapacityInput(saved.minRepaymentCapacityInput);
    setMaxMonthlyObligationInput(saved.maxMonthlyObligationInput);
    setMaxProjectedDtiInput(saved.maxProjectedDtiInput ?? '');
    setMaxActiveOverdueDaysInput(saved.maxActiveOverdueDaysInput);
    setMaxLateInstallmentsInput(saved.maxLateInstallmentsInput);
    setFloorMode(saved.floorMode);
    setMinFtsInput(saved.minFtsInput);
    setSuggestion(saved.suggestion);
    setSuggestionParamsKey(saved.suggestionParamsKey);
    setConfirmationState(saved.confirmationState);
    setDisbursementMode(saved.disbursementMode);
    setAutoDelegationAccepted(saved.autoDelegationAccepted);
  });

  const refresh = useCallback(async () => {
    const result = await v2Phase04Client.lender.listPackageVersions();
    if (result.ok) {
      setVersions(result.data);
      setLoadError('');
    } else {
      if (['UNAUTHENTICATED', 'FORBIDDEN'].includes(result.error.code)) setVersions(null);
      setLoadError(result.error.message);
    }
    setLoading(false);
  }, [setVersions]);
  const refreshOnChange = useCallback(() => refresh(), [refresh, reloadTick]);
  useBackgroundRefresh(refreshOnChange);

  const currentPackageParamsKey = JSON.stringify({
    name: name.trim(),
    productType: productType.trim() || null,
    minAmountVnd: minAmountVnd.trim(),
    maxAmountVnd: maxAmountVnd.trim(),
    minTermMonths: minTermMonths.trim(),
    maxTermMonths: maxTermMonths.trim(),
    annualInterestPct: annualInterestPct.trim(),
    repaymentMethod,
    conditions: conditions.trim() || null,
    expectations: expectations.trim() || null,
  });

  const isSuggestionStale = Boolean(
    suggestion && suggestionParamsKey !== currentPackageParamsKey,
  );

  const trimmedMinFts = minFtsInput.trim();
  const hasMinFts = trimmedMinFts !== '';
  const parsedMinFts = hasMinFts ? Number(trimmedMinFts) : null;
  const isMinFtsValid =
    !hasMinFts ||
    (parsedMinFts !== null &&
      Number.isInteger(parsedMinFts) &&
      parsedMinFts >= 0 &&
      parsedMinFts <= 100);
  const isFloorConfirmed = Boolean(
    confirmationState?.confirmed &&
      confirmationState.paramsKey === currentPackageParamsKey &&
      confirmationState.minFtsValue === trimmedMinFts,
  );
  const isEditedFromSuggestion = Boolean(
    suggestion &&
      !isSuggestionStale &&
      hasMinFts &&
      parsedMinFts !== suggestion.suggestedMinFts,
  );

  const drafts = versions.filter((v) => v.status === 'DRAFT');
  const pendingSync = versions.filter(
    (v) => v.status === 'PENDING_POLICY_SYNC',
  );
  const published = versions.filter((v) => v.status === 'PUBLISHED');
  const archived = versions.filter(
    (v) =>
      v.status === 'HIDDEN' ||
      v.status === 'SUPERSEDED' ||
      v.status === 'WITHDRAWN',
  );

  const reload = () => {
    setLoading(true);
    setLoadError('');
    setReloadTick((v) => v + 1);
  };

  const resetWizard = () => {
    wizardDraft.clear();
    setStep(1);
    setEditingDraftId(null);
    setTargetPackageId('');
    setName('');
    setProductType('');
    setMinAmountVnd('20000000');
    setMaxAmountVnd('300000000');
    setMinTermMonths('6');
    setMaxTermMonths('36');
    setAnnualInterestPct('11.5');
    setRepaymentMethod('AMORTIZED_FIXED');
    setConditions('');
    setExpectations('');
    setMinCashFlowInput('');
    setMinRepaymentCapacityInput('');
    setMaxMonthlyObligationInput('');
    setMaxProjectedDtiInput('');
    setMaxActiveOverdueDaysInput('0');
    setMaxLateInstallmentsInput('1');
    setFloorMode('MANUAL');
    setShowFormulaPanel(false);
    setMinFtsInput('');
    setSuggestion(null);
    setSuggestionParamsKey(null);
    setSuggestionError('');
    setConfirmationState(null);
    setDisbursementMode('MANUAL');
    setAutoDelegationAccepted(false);
    setShowAutoConsentModal(false);
    setPolicyAccepted(false);
    setFormError('');
    createIdemRef.current = null;
  };

  const populateFromVersion = (
    pkg: V2ManagedPackageVersion,
    mode: 'EDIT_DRAFT' | 'NEW_VERSION',
  ) => {
    setEditingDraftId(mode === 'EDIT_DRAFT' ? pkg.packageVersionId : null);
    setTargetPackageId(pkg.id);
    setName(pkg.name);
    setProductType(pkg.productType ?? '');
    setMinAmountVnd(String(pkg.minAmountVnd));
    setMaxAmountVnd(String(pkg.maxAmountVnd));
    setMinTermMonths(String(pkg.minTermMonths));
    setMaxTermMonths(String(pkg.maxTermMonths));
    setAnnualInterestPct(String(pkg.annualInterestPct));
    setRepaymentMethod(pkg.repaymentMethod);
    setConditions(pkg.conditions ?? '');
    setExpectations(pkg.expectations ?? '');
    setMinCashFlowInput(
      pkg.rules?.minCashFlow != null ? String(pkg.rules.minCashFlow) : '',
    );
    setMinRepaymentCapacityInput(
      pkg.rules?.minRepaymentCapacity != null
        ? String(pkg.rules.minRepaymentCapacity)
        : '',
    );
    setMaxMonthlyObligationInput(
      pkg.rules?.maxMonthlyObligationVnd != null
        ? String(pkg.rules.maxMonthlyObligationVnd)
        : '',
    );
    setMaxProjectedDtiInput(pkg.rules?.maxProjectedDtiBps == null ? '' : String(pkg.rules.maxProjectedDtiBps / 100));
    setMaxActiveOverdueDaysInput(
      pkg.rules?.maxActiveOverdueDays != null
        ? String(pkg.rules.maxActiveOverdueDays)
        : '0',
    );
    setMaxLateInstallmentsInput(
      pkg.rules?.maxLateInstallments != null
        ? String(pkg.rules.maxLateInstallments)
        : '1',
    );
    setMinFtsInput(pkg.minFts != null ? String(pkg.minFts) : '');
    setSuggestion(null);
    setSuggestionParamsKey(null);
    setSuggestionError('');
    setConfirmationState(null);
    const nextMode = pkg.disbursementMode ?? 'MANUAL';
    setDisbursementMode(nextMode);
    setAutoDelegationAccepted(nextMode === 'AUTO');
    setPolicyAccepted(false);
    setFormError('');
    setStep(1);
  };

  const validateBasePackageParams = () => {
    const trimmedName = name.trim();
    const minAmt = Number(minAmountVnd);
    const maxAmt = Number(maxAmountVnd);
    const minTerm = Number(minTermMonths);
    const maxTerm = Number(maxTermMonths);
    const rate = Number(annualInterestPct);

    if (trimmedName.length < 3) {
      return {
        ok: false as const,
        error: 'Tên gói vay cần tối thiểu 3 ký tự.',
      };
    }
    if (
      !Number.isFinite(minAmt) ||
      !Number.isFinite(maxAmt) ||
      minAmt <= 0 ||
      maxAmt < minAmt
    ) {
      return {
        ok: false as const,
        error: 'Hạn mức tối đa phải lớn hơn hoặc bằng hạn mức tối thiểu.',
      };
    }
    if (
      !Number.isFinite(minTerm) ||
      !Number.isFinite(maxTerm) ||
      minTerm < 1 ||
      maxTerm < minTerm
    ) {
      return {
        ok: false as const,
        error: 'Kỳ hạn tối đa phải lớn hơn hoặc bằng kỳ hạn tối thiểu.',
      };
    }
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      return {
        ok: false as const,
        error: 'Lãi suất năm (%/năm) phải nằm trong khoảng 0 đến 100.',
      };
    }

    return {
      ok: true as const,
      values: {
        name: trimmedName,
        productType: productType.trim() || null,
        minAmountVnd: minAmt,
        maxAmountVnd: maxAmt,
        minTermMonths: minTerm,
        maxTermMonths: maxTerm,
        annualInterestPct: rate,
        repaymentMethod,
        conditions: conditions.trim() || null,
        expectations: expectations.trim() || null,
      },
    };
  };

  const buildRulesPayload = (): V2PackagePolicyRules => ({
    minCashFlow: parseOptionalInt(minCashFlowInput),
    minRepaymentCapacity: parseOptionalInt(minRepaymentCapacityInput),
    minSavings: null,
    minReserve: null,
    minIncomeStability: null,
    maxMonthlyObligationVnd: parseOptionalInt(maxMonthlyObligationInput),
    ...(maxProjectedDtiInput.trim() ? { maxProjectedDtiBps: parseDtiLimit(maxProjectedDtiInput) } : {}),
    maxActiveOverdueDays: parseOptionalInt(maxActiveOverdueDaysInput),
    maxLateInstallments: parseOptionalInt(maxLateInstallmentsInput),
  });

  const handleSuggestFloor = async () => {
    setSuggestionError('');
    setFormError('');

    const validated = validateBasePackageParams();
    if (!validated.ok) {
      setSuggestionError(validated.error);
      return;
    }

    const requestParamsKey = currentPackageParamsKey;
    setSuggesting(true);
    const result = await v2Phase04Client.lender.suggestFtsFloor(
      validated.values,
    );
    setSuggesting(false);

    if (!result.ok) {
      const fallbackNote =
        ' Bạn vẫn có thể nhập tay điểm sàn bên dưới hoặc để trống nếu không đặt ngưỡng.';
      setSuggestionError(`${result.error.message}${fallbackNote}`);
      return;
    }

    setSuggestion(result.data);
    setSuggestionParamsKey(requestParamsKey);
    setMinFtsInput(String(result.data.suggestedMinFts));
    setConfirmationState(null);
  };

  const handleFormulaRunAi = async () => {
    setShowFormulaPanel(false);
    setFloorMode('AI');
    await handleSuggestFloor();
  };

  const handleDismissStaleSuggestion = () => {
    setSuggestion(null);
    setSuggestionParamsKey(null);
    setSuggestionError('');
    setConfirmationState(null);
  };

  const handleSelectDisbursementMode = (nextMode: V2DisbursementMode) => {
    setFormError('');
    if (nextMode === 'MANUAL') {
      setDisbursementMode('MANUAL');
      setAutoDelegationAccepted(false);
      setShowAutoConsentModal(false);
      return;
    }
    if (autoDelegationAccepted) {
      setDisbursementMode('AUTO');
      return;
    }
    setShowAutoConsentModal(true);
  };

  const handleConfirmAutoConsent = () => {
    setAutoDelegationAccepted(true);
    setDisbursementMode('AUTO');
    setShowAutoConsentModal(false);
    pushToast(
      'Đã xác nhận ủy quyền giải ngân tự động (Contract & FinTrust Admin).',
      'success',
    );
  };

  const handleCancelAutoConsent = () => {
    setShowAutoConsentModal(false);
    setDisbursementMode('MANUAL');
    setAutoDelegationAccepted(false);
  };

  const validateStepBeforeAdvance = (current: WizardStepId): string | null => {
    if (current === 1) {
      const validated = validateBasePackageParams();
      return validated.ok ? null : validated.error;
    }
    if (current === 2 && maxProjectedDtiInput.trim() && parseDtiLimit(maxProjectedDtiInput) === null) {
      return 'Ngưỡng DTI dự kiến phải từ 0 đến 100%, tối đa hai chữ số thập phân.';
    }
    if (current === 3 && hasMinFts) {
      if (!isMinFtsValid || parsedMinFts === null) {
        return 'Điểm sàn FTS phải là số nguyên từ 0 đến 100.';
      }
      if (!isFloorConfirmed) {
        return isSuggestionStale
          ? 'Thông số gói vay hoặc kỳ vọng đã thay đổi sau khi lấy gợi ý điểm sàn. Vui lòng bấm Gợi ý điểm sàn lại hoặc bỏ gợi ý cũ và xác nhận ngưỡng thủ công.'
          : 'Vui lòng đánh dấu xác nhận điểm sàn FTS trước khi sang bước tiếp theo.';
      }
    }
    if (
      current === 4 &&
      disbursementMode === 'AUTO' &&
      !autoDelegationAccepted
    ) {
      return 'Chế độ Giải ngân tự động yêu cầu xác nhận ủy quyền chính sách LENDING-DEMO-POLICY-1.';
    }
    return null;
  };

  const handleNextStep = () => {
    const err = validateStepBeforeAdvance(step);
    if (err) {
      setFormError(err);
      return;
    }
    setFormError('');
    if (step < 5) {
      setStep((prev) => (prev + 1) as WizardStepId);
    }
  };

  const handlePrevStep = () => {
    setFormError('');
    if (step > 1) {
      setStep((prev) => (prev - 1) as WizardStepId);
    }
  };

  const buildVersionPayload = (): {
    ok: true;
    payload: V2PackageVersionInput;
  } | {
    ok: false;
    error: string;
  } => {
    const validated = validateBasePackageParams();
    if (!validated.ok) return validated;

    const ruleError = validateStepBeforeAdvance(2);
    if (ruleError) return { ok: false, error: ruleError };

    if (hasMinFts) {
      if (!isMinFtsValid || parsedMinFts === null) {
        return {
          ok: false,
          error: 'Điểm sàn FTS phải là số nguyên từ 0 đến 100.',
        };
      }
      if (!isFloorConfirmed) {
        return {
          ok: false,
          error: isSuggestionStale
            ? 'Thông số gói vay đã thay đổi sau khi lấy gợi ý điểm sàn. Vui lòng lấy gợi ý lại hoặc xác nhận ngưỡng thủ công trước khi lưu.'
            : 'Vui lòng xác nhận điểm sàn FTS trước khi lưu bản nháp.',
        };
      }
    }

    if (disbursementMode === 'AUTO' && !autoDelegationAccepted) {
      return {
        ok: false,
        error:
          'Cần xác nhận ủy quyền cho Contract và FinTrust Admin khi chọn giải ngân tự động.',
      };
    }

    const payload: V2PackageVersionInput = {
      packageId: targetPackageId.trim() ? targetPackageId.trim() : null,
      ...validated.values,
      minFts: hasMinFts && parsedMinFts !== null ? parsedMinFts : null,
      disbursementMode,
      rules: buildRulesPayload(),
    };

    if (hasMinFts && parsedMinFts !== null) {
      payload.floorConfirmed = true;
      if (suggestion && !isSuggestionStale) {
        payload.suggestionFingerprint = suggestion.suggestionFingerprint;
      }
    }

    return { ok: true, payload };
  };

  const saveDraftInternal = async (): Promise<V2ManagedPackageVersion | null> => {
    setFormError('');
    const built = buildVersionPayload();
    if (!built.ok) {
      setFormError(built.error);
      return null;
    }

    const fingerprint = JSON.stringify({
      editingDraftId,
      payload: built.payload,
    });
    if (createIdemRef.current?.fingerprint !== fingerprint) {
      createIdemRef.current = {
        fingerprint,
        key:
          globalThis.crypto?.randomUUID?.() ??
          `pkgver-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      };
    }

    setSubmitting(true);
    const result = editingDraftId
      ? await v2Phase04Client.lender.updatePackageVersion(
          editingDraftId,
          built.payload,
          createIdemRef.current.key,
        )
      : await v2Phase04Client.lender.createPackageVersion(
          built.payload,
          createIdemRef.current.key,
        );
    setSubmitting(false);

    if (!result.ok) {
      if (result.error.code === 'FTS_SUGGESTION_STALE') {
        setConfirmationState(null);
      }
      setFormError(result.error.message);
      return null;
    }

    createIdemRef.current = null;
    setEditingDraftId(result.data.packageVersionId);
    return result.data;
  };

  const handleSaveDraft = () => wizardDraft.save();

  const handleSaveAndPublish = async () => {
    setFormError('');
    setPublishError('');
    if (!policyAccepted) {
      setFormError(
        `Vui lòng xác nhận đồng ý chính sách ${POLICY_VERSION} trước khi công bố gói vay.`,
      );
      return;
    }

    const saved = await saveDraftInternal();
    if (!saved) return;

    setPublishingId(saved.packageVersionId);
    const pubRes = await v2Phase04Client.lender.publishPackageVersion(
      saved.packageVersionId,
      {
        policyVersion: POLICY_VERSION,
        policyAccepted: true,
        automaticDelegationAccepted:
          disbursementMode === 'AUTO' && autoDelegationAccepted,
      },
    );
    setPublishingId(null);

    if (!pubRes.ok) {
      setPublishError(pubRes.error.message);
      setFormError(pubRes.error.message);
      reload();
      return;
    }

    setLastPublished(pubRes.data);
    pushToast(
      `Đã công bố gói "${pubRes.data.name}" (${disbursementMode === 'AUTO' ? 'Giải ngân tự động' : 'Giải ngân thủ công'}).`,
      'success',
    );
    resetWizard();
    reload();
  };

  const handlePublishExistingDraft = async (draft: V2ManagedPackageVersion) => {
    setPublishingId(draft.packageVersionId);
    setPublishError('');
    const result = await v2Phase04Client.lender.publishPackageVersion(
      draft.packageVersionId,
      {
        policyVersion: POLICY_VERSION,
        policyAccepted: true,
        automaticDelegationAccepted: draft.disbursementMode === 'AUTO',
      },
    );
    setPublishingId(null);

    if (!result.ok) {
      setPublishError(result.error.message);
      return;
    }

    setLastPublished(result.data);
    pushToast(
      `Đã công bố gói "${result.data.name}" lên Marketplace công khai.`,
      'success',
    );
    reload();
  };

  const handleHideVersion = async (pkg: V2ManagedPackageVersion) => {
    setHidingId(pkg.packageVersionId);
    setPublishError('');
    const res = await v2Phase04Client.lender.hidePackageVersion(
      pkg.packageVersionId,
    );
    setHidingId(null);
    if (!res.ok) {
      setPublishError(res.error.message);
      return;
    }
    pushToast(
      `Đã ẩn phiên bản v${pkg.versionNumber} của gói "${pkg.name}" khỏi danh mục công khai.`,
      'info',
    );
    reload();
  };

  const handleInspectPolicy = async (packageVersionId: string) => {
    setPolicyLoadingId(packageVersionId);
    const res =
      await v2Phase04Client.lender.getPackageVersionPolicy(packageVersionId);
    setPolicyLoadingId(null);
    if (!res.ok) {
      pushToast(res.error.message, 'error');
      return;
    }
    setInspectedPolicy(res.data);
  };

  const currentFloorBand =
    hasMinFts && isMinFtsValid && parsedMinFts !== null
      ? getFtsBand(parsedMinFts)
      : null;

  if (!wizardDraft.ready) return (
    <section className="ft-card ft-card-pad ft-stack-sm" aria-label="Bản nháp gói vay">
      <p role="status">{wizardDraft.message || 'Đang tải bản nháp gói vay…'}</p>
      {wizardDraft.hydrationError && <Button variant="outline" onClick={wizardDraft.retry}>Thử lại</Button>}
    </section>
  );

  return (
    <div className="ft-stack-lg">
      {/* 5-Step Package Creation Wizard */}
      <section
        className="ft-card ft-loan-wizard"
        aria-label="Trình tạo gói vay 5 bước"
      >
        <div className="ft-loan-wizard-header">
          <div className="ft-loan-wizard-heading">
            <span className="ft-loan-wizard-mark"><Layers size={23} aria-hidden="true" /></span>
            <div>
              <h2>
                {editingDraftId
                  ? `Chỉnh sửa bản nháp ${editingDraftId.slice(0, 12)}`
                  : targetPackageId
                    ? `Tạo phiên bản mới cho gói ${targetPackageId.slice(0, 12)}`
                    : 'Tạo bản nháp gói vay mới · Trình tạo gói vay 5 bước'}
              </h2>
              <p
                style={{
                  margin: '2px 0 0',
                  fontSize: '0.8125rem',
                  color: 'var(--ft-text-secondary)',
                }}
              >
                Hợp đồng <code>lending-demo-api-v1</code> · Chính sách{' '}
                <code>{POLICY_VERSION}</code>
              </p>
            </div>
          </div>
          <div className="ft-row" style={{ gap: 8 }}>
            {(editingDraftId || targetPackageId) && (
              <Button size="sm" variant="ghost" onClick={resetWizard}>
                Tạo gói mới từ đầu
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              className="ft-loan-wizard-save"
              disabled={submitting}
              onClick={() => void handleSaveDraft()}
            >
              <Save size={16} aria-hidden="true" />
              {submitting ? 'Đang lưu...' : 'Lưu bản nháp'}
            </Button>
          </div>
        </div>

        {wizardDraft.message && <small role="status">{wizardDraft.message}</small>}
        <nav className="ft-loan-wizard-steps" aria-label="Các bước tạo gói vay">
          {WIZARD_STEPS.map(item => (
            <button key={item.id} type="button" aria-current={step === item.id ? 'step' : undefined}
              className={step > item.id ? 'is-complete' : undefined}
              onClick={() => {
                const error = item.id > step ? validateStepBeforeAdvance(step) : '';
                setFormError(error || '');
                if (!error) setStep(item.id);
              }}>
              <span className="ft-loan-wizard-step-number">
                {step > item.id ? <CheckCircle2 size={17} aria-hidden="true" /> : item.id}
              </span>
              <span>{item.short}</span>
            </button>
          ))}
        </nav>

        <div className="ft-loan-wizard-summary">
          <div className="ft-loan-wizard-summary-item">
            <HeartPulse size={20} aria-hidden="true" />
            <strong>Điểm sàn sức khỏe tài chính (FTS)</strong>
            <Badge tone={hasMinFts && isMinFtsValid ? 'success' : 'neutral'}>
              {hasMinFts && isMinFtsValid ? formatMinFtsLabel(parsedMinFts) : 'Chưa thiết lập điểm sàn'}
            </Badge>
          </div>
          <div className="ft-loan-wizard-summary-item">
            <Coins size={20} aria-hidden="true" />
            <strong>Giải ngân</strong>
            <Badge tone="success">{disbursementMode === 'AUTO' ? 'Tự động (AUTO)' : 'Thủ công (MANUAL)'}</Badge>
          </div>
          {isSuggestionStale && <Badge tone="warning">Gợi ý điểm sàn đã cũ</Badge>}
          {step !== 3 && (
            <button type="button" className="ft-btn ft-btn-outline ft-btn-sm ft-loan-wizard-suggest"
              onClick={() => setStep(3)}>
              <Sparkles size={15} aria-hidden="true" />
              Gợi ý điểm sàn
            </button>
          )}
        </div>

        {/* STEP 1: Thông tin gói */}
        {step === 1 && (
          <div className="ft-stack-md" data-wizard-step="1">
            <h3 className="ft-loan-wizard-step-heading">
              Bước 1/5 — Thông tin cơ bản của gói vay
            </h3>
            <div className="ft-grid ft-grid-2">
              <FormField label="Tên gói vay" required>
                {(props) => (
                  <span className="ft-loan-wizard-input">
                    <Tag size={18} aria-hidden="true" />
                    <input
                      {...props}
                      type="text"
                      className="ft-input"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ví dụ: FinTrust Demo Hải Đăng"
                    />
                  </span>
                )}
              </FormField>

              <FormField
                label="Loại gói vay (tùy chọn)"
                helpText="Ví dụ: Tín chấp, Tiêu dùng, Vốn lưu động."
              >
                {(props) => (
                  <span className="ft-loan-wizard-input">
                    <Layers size={18} aria-hidden="true" />
                    <input
                      {...props}
                      type="text"
                      className="ft-input"
                      value={productType}
                      onChange={(e) => setProductType(e.target.value)}
                      placeholder="Tín chấp"
                    />
                  </span>
                )}
              </FormField>

              <FormField label="Lãi suất năm (%/năm)" required>
                {(props) => (
                  <span className="ft-loan-wizard-input">
                    <Percent size={18} aria-hidden="true" />
                    <input
                      {...props}
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      className="ft-input"
                      value={annualInterestPct}
                      onChange={(e) => setAnnualInterestPct(e.target.value)}
                    />
                  </span>
                )}
              </FormField>

              <FormField label="Phương thức trả nợ" required>
                {(props) => (
                  <span className="ft-loan-wizard-input">
                    <CalendarDays size={18} aria-hidden="true" />
                    <select
                      {...props}
                      className="ft-select"
                      value={repaymentMethod}
                      onChange={(e) =>
                        setRepaymentMethod(e.target.value as V2RepaymentMethod)
                      }
                    >
                      <option value="AMORTIZED_FIXED">
                        {REPAYMENT_LABELS.AMORTIZED_FIXED}
                      </option>
                      <option value="EQUAL_PRINCIPAL">
                        {REPAYMENT_LABELS.EQUAL_PRINCIPAL}
                      </option>
                    </select>
                  </span>
                )}
              </FormField>

              <FormField label="Hạn mức tối thiểu (VND)" required>
                {(props) => (
                  <span className="ft-loan-wizard-input">
                    <Coins size={18} aria-hidden="true" />
                    <input
                      {...props}
                      type="number"
                      min="1000000"
                      step="1000000"
                      className="ft-input"
                      value={minAmountVnd}
                      onChange={(e) => setMinAmountVnd(e.target.value)}
                    />
                  </span>
                )}
              </FormField>

              <FormField label="Hạn mức tối đa (VND)" required>
                {(props) => (
                  <span className="ft-loan-wizard-input">
                    <Coins size={18} aria-hidden="true" />
                    <input
                      {...props}
                      type="number"
                      min="1000000"
                      step="1000000"
                      className="ft-input"
                      value={maxAmountVnd}
                      onChange={(e) => setMaxAmountVnd(e.target.value)}
                    />
                  </span>
                )}
              </FormField>

              <FormField label="Kỳ hạn tối thiểu (tháng)" required>
                {(props) => (
                  <span className="ft-loan-wizard-input">
                    <CalendarDays size={18} aria-hidden="true" />
                    <input
                      {...props}
                      type="number"
                      min="1"
                      className="ft-input"
                      value={minTermMonths}
                      onChange={(e) => setMinTermMonths(e.target.value)}
                    />
                  </span>
                )}
              </FormField>

              <FormField label="Kỳ hạn tối đa (tháng)" required>
                {(props) => (
                  <span className="ft-loan-wizard-input">
                    <CalendarDays size={18} aria-hidden="true" />
                    <input
                      {...props}
                      type="number"
                      min="1"
                      className="ft-input"
                      value={maxTermMonths}
                      onChange={(e) => setMaxTermMonths(e.target.value)}
                    />
                  </span>
                )}
              </FormField>
            </div>

            <FormField
              label="Điều kiện và mô tả ngắn (tùy chọn)"
              helpText="Hiển thị trên Marketplace công khai để người vay nắm rõ yêu cầu."
            >
              {(props) => (
                <span className="ft-loan-wizard-input">
                  <FileText size={18} aria-hidden="true" />
                  <textarea
                    {...props}
                    rows={2}
                    className="ft-textarea"
                    value={conditions}
                    onChange={(e) => setConditions(e.target.value)}
                    placeholder="Ví dụ: Có thu nhập ổn định qua tài khoản ngân hàng, không có nợ quá hạn."
                  />
                </span>
              )}
            </FormField>
          </div>
        )}

        {/* STEP 2: Kỳ vọng & Quy tắc */}
        {step === 2 && (
          <div className="ft-stack-md" data-wizard-step="2">
            <div>
              <h3 className="ft-loan-wizard-step-heading">
                Bước 2/5 — Kỳ vọng người vay & Quy tắc hợp đồng
              </h3>
              <p
                style={{
                  margin: '4px 0 0',
                  fontSize: '0.875rem',
                  color: 'var(--ft-text-secondary)',
                }}
              >
                Kỳ vọng được gửi kèm khi dùng <strong>FinTrustAI phân tích</strong>{' '}
                điểm sàn ở Bước 3. Khi kỳ vọng thay đổi, gợi ý điểm sàn cũ sẽ tự
                động đánh dấu cần cập nhật lại.
              </p>
            </div>

            <FormField
              label="Kỳ vọng của tổ chức về hồ sơ người vay"
              helpText="Ví dụ: Thu nhập đủ trả theo lịch, ưu tiên dòng tiền ổn định, hạn chế nợ trễ hạn."
            >
              {(props) => (
                <textarea
                  {...props}
                  rows={3}
                  className="ft-textarea"
                  value={expectations}
                  onChange={(e) => setExpectations(e.target.value)}
                  placeholder="Thu nhập đủ để trả theo lịch, dòng tiền ròng dương và không có nợ quá hạn."
                />
              )}
            </FormField>

            <div
              className="ft-stack-sm"
              style={{
                padding: '14px 16px',
                borderRadius: 10,
                border: '1px solid var(--ft-border)',
                background: 'var(--ft-bg-subtle)',
              }}
            >
              <strong style={{ fontSize: '0.875rem' }}>
                Ngưỡng quy tắc đánh giá tự động (Smart Contract · tùy chọn)
              </strong>
              <div className="ft-grid ft-grid-2">
                <FormField label="Điểm dòng tiền tối thiểu (0–100)">
                  {(props) => (
                    <input
                      {...props}
                      type="number"
                      min="0"
                      max="100"
                      className="ft-input"
                      value={minCashFlowInput}
                      onChange={(e) => setMinCashFlowInput(e.target.value)}
                      placeholder="Ví dụ: 80"
                    />
                  )}
                </FormField>
                <FormField label="Điểm khả năng trả nợ tối thiểu (0–100)">
                  {(props) => (
                    <input
                      {...props}
                      type="number"
                      min="0"
                      max="100"
                      className="ft-input"
                      value={minRepaymentCapacityInput}
                      onChange={(e) =>
                        setMinRepaymentCapacityInput(e.target.value)
                      }
                      placeholder="Ví dụ: 70"
                    />
                  )}
                </FormField>
                <FormField label="Nghĩa vụ trả nợ tối đa/tháng (VND)">
                  {(props) => (
                    <input
                      {...props}
                      type="number"
                      min="0"
                      step="500000"
                      className="ft-input"
                      value={maxMonthlyObligationInput}
                      onChange={(e) =>
                        setMaxMonthlyObligationInput(e.target.value)
                      }
                      placeholder="Ví dụ: 5000000"
                    />
                  )}
                </FormField>
                <FormField label="DTI dự kiến tối đa (%)">
                  {(props) => (
                    <input
                      {...props}
                      type="text"
                      inputMode="decimal"
                      className="ft-input"
                      value={maxProjectedDtiInput}
                      onChange={(event) => setMaxProjectedDtiInput(event.target.value)}
                      placeholder="Tùy chọn"
                    />
                  )}
                </FormField>
                <FormField label="Số ngày quá hạn đang mở tối đa">
                  {(props) => (
                    <input
                      {...props}
                      type="number"
                      min="0"
                      className="ft-input"
                      value={maxActiveOverdueDaysInput}
                      onChange={(e) =>
                        setMaxActiveOverdueDaysInput(e.target.value)
                      }
                    />
                  )}
                </FormField>
                <FormField label="Số kỳ trễ hạn lịch sử tối đa">
                  {(props) => (
                    <input
                      {...props}
                      type="number"
                      min="0"
                      className="ft-input"
                      value={maxLateInstallmentsInput}
                      onChange={(e) =>
                        setMaxLateInstallmentsInput(e.target.value)
                      }
                    />
                  )}
                </FormField>
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: Điểm sàn FTS */}
        {step === 3 && (
          <div className="ft-stack-md" data-wizard-step="3">
            <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div className="ft-row" style={{ gap: 8 }}>
                <Gauge size={18} color="var(--ft-primary)" aria-hidden="true" />
                <h3 className="ft-loan-wizard-step-heading">
                  Bước 3/5 — Điểm sàn sức khỏe tài chính (FTS)
                </h3>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setShowFormulaPanel((v) => !v)}
              >
                <BookOpen size={14} aria-hidden="true" />
                {showFormulaPanel
                  ? 'Ẩn công thức FTS-DEMO-0.2'
                  : 'Xem công thức FTS-DEMO-0.2'}
              </Button>
            </div>

            <p
              style={{
                margin: 0,
                fontSize: '0.875rem',
                color: 'var(--ft-text-secondary)',
              }}
            >
              Hồ sơ dưới điểm sàn vẫn được nộp và chuyển sang quy trình xét duyệt
              ngoại lệ thủ công (TH3 · Admin thẩm định trước khi bàn giao tổ
              chức). Tổ chức có thể tự nhập hoặc dùng FinTrustAI gợi ý.
            </p>

            {/* Formula Panel */}
            {showFormulaPanel && (
              <div
                role="region"
                aria-label="Bảng công thức FTS-DEMO-0.2"
                className="ft-stack-sm"
                style={{
                  padding: '16px',
                  borderRadius: 10,
                  border: '1.5px solid var(--ft-primary)',
                  background: 'rgba(4, 120, 87, 0.04)',
                }}
              >
                <div className="ft-row-between">
                  <strong style={{ fontSize: '0.9375rem' }}>
                    Công thức tính điểm FTS (`FTS-DEMO-0.2`)
                  </strong>
                  <Badge tone="info">Thang 0–100</Badge>
                </div>
                <ul
                  style={{
                    margin: 0,
                    paddingLeft: 18,
                    fontSize: '0.8125rem',
                    lineHeight: 1.6,
                    color: 'var(--ft-text-primary)',
                  }}
                >
                  <li><strong>Khả năng trả nợ (30%)</strong> · Nghĩa vụ trả nợ tháng chia cho thu nhập ròng trung bình.</li>
                  <li><strong>Khả năng tích lũy (25%)</strong> · Thu nhập còn lại sau chi tiêu và trả nợ chia cho thu nhập ròng trung bình.</li>
                  <li><strong>Quỹ dự phòng (25%)</strong> · Số dư dự phòng chia cho chi thiết yếu trung bình, chưa gồm trả nợ.</li>
                  <li><strong>Ổn định thu nhập (20%)</strong> · Độ lệch chuẩn tổng thể chia cho thu nhập ròng trung bình trong sáu tháng.</li>
                  <li>Mỗi chỉ số được quy đổi thành điểm 0–100. Điểm FTS là tổng có trọng số, làm tròn đến số nguyên gần nhất.</li>
                  <li>Điểm dòng tiền vẫn có thể dùng làm điều kiện riêng của gói vay.</li>
                </ul>
                <div className="ft-row" style={{ gap: 10, flexWrap: 'wrap' }}>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setShowFormulaPanel(false);
                      setFloorMode('MANUAL');
                    }}
                  >
                    Đồng ý
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    disabled={suggesting}
                    onClick={() => void handleFormulaRunAi()}
                  >
                    <Sparkles size={14} aria-hidden="true" />
                    FinTrustAI phân tích
                  </Button>
                </div>
              </div>
            )}

            {/* Mode Switcher */}
            <div className="ft-row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`ft-btn ft-btn-sm ${floorMode === 'MANUAL' ? 'ft-btn-primary' : 'ft-btn-secondary'}`}
                onClick={() => setFloorMode('MANUAL')}
              >
                Tự nhập điểm sàn
              </button>
              <button
                type="button"
                className={`ft-btn ft-btn-sm ${floorMode === 'AI' ? 'ft-btn-primary' : 'ft-btn-secondary'}`}
                onClick={() => setFloorMode('AI')}
              >
                <Sparkles size={14} aria-hidden="true" />
                FinTrustAI phân tích
              </button>
              {floorMode === 'AI' && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={suggesting}
                  onClick={() => void handleSuggestFloor()}
                >
                  <Sparkles size={14} aria-hidden="true" />
                  {suggesting ? 'Đang phân tích...' : 'Gợi ý điểm sàn'}
                </Button>
              )}
            </div>

            {suggestionError && (
              <div className="ft-alert ft-alert-warning" role="alert">
                <AlertTriangle size={16} aria-hidden="true" />
                <span>{suggestionError}</span>
              </div>
            )}

            {suggestion && (
              <div
                className="ft-stack-xs"
                style={{
                  padding: '12px 14px',
                  borderRadius: 10,
                  border: isSuggestionStale
                    ? '1px solid var(--ft-warning)'
                    : '1px solid var(--ft-primary)',
                  background: isSuggestionStale
                    ? 'rgba(245, 158, 11, 0.08)'
                    : 'rgba(4, 120, 87, 0.06)',
                }}
              >
                <div
                  className="ft-row-between"
                  style={{ flexWrap: 'wrap', gap: 8 }}
                >
                  <div className="ft-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <strong>
                      Điểm sàn gợi ý: {suggestion.suggestedMinFts}/100
                    </strong>
                    <Badge tone="info">
                      {getFloorSourceLabel(suggestion.source)}
                    </Badge>
                    {isSuggestionStale && (
                      <Badge tone="warning">
                        Đã cũ · cần lấy lại gợi ý (FTS_SUGGESTION_STALE)
                      </Badge>
                    )}
                    {isEditedFromSuggestion && (
                      <Badge tone="neutral">Đã chỉnh tay</Badge>
                    )}
                  </div>
                  {isSuggestionStale && (
                    <div className="ft-row" style={{ gap: 6 }}>
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        disabled={suggesting}
                        onClick={() => void handleSuggestFloor()}
                      >
                        Lấy gợi ý lại
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={handleDismissStaleSuggestion}
                      >
                        Bỏ gợi ý cũ
                      </Button>
                    </div>
                  )}
                </div>
                <p
                  style={{
                    margin: 0,
                    fontSize: '0.8125rem',
                    color: 'var(--ft-text-secondary)',
                  }}
                >
                  {suggestion.reason}
                </p>
              </div>
            )}

            <div className="ft-grid ft-grid-2">
              <FormField
                label="Điểm sàn FTS áp dụng (0–100, để trống nếu không đặt)"
                helpText={
                  currentFloorBand
                    ? `Phân loại: ${currentFloorBand.label} (${currentFloorBand.range})`
                    : 'Đang để trống: Không đặt điểm sàn.'
                }
                error={
                  hasMinFts && !isMinFtsValid
                    ? 'Nhập số nguyên từ 0 đến 100.'
                    : undefined
                }
              >
                {(props) => (
                  <input
                    {...props}
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    className="ft-input"
                    value={minFtsInput}
                    onChange={(e) => {
                      setMinFtsInput(e.target.value);
                      setConfirmationState(null);
                    }}
                    placeholder="Ví dụ: 70 hoặc 84"
                  />
                )}
              </FormField>

              <div
                className="ft-stack-xs"
                style={{ justifyContent: 'center', fontSize: '0.8125rem' }}
              >
                <div>
                  <strong>Hiển thị công khai:</strong>{' '}
                  {formatMinFtsLabel(
                    hasMinFts && isMinFtsValid ? parsedMinFts : null,
                  )}
                </div>
                <div style={{ color: 'var(--ft-text-secondary)' }}>
                  Thang điểm FinTrust: 85–100 Tốt · 70–84 Khá · 50–69 Trung bình
                  · 0–49 Yếu.
                </div>
              </div>
            </div>

            {hasMinFts && isMinFtsValid && parsedMinFts !== null && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 8,
                  border: '1px solid var(--ft-border)',
                  background: '#ffffff',
                  cursor: 'pointer',
                  fontSize: '0.875rem',
                }}
              >
                <input
                  type="checkbox"
                  checked={isFloorConfirmed}
                  disabled={isSuggestionStale}
                  onChange={(e) =>
                    setConfirmationState(
                      e.target.checked
                        ? {
                            confirmed: true,
                            paramsKey: currentPackageParamsKey,
                            minFtsValue: trimmedMinFts,
                          }
                        : null,
                    )
                  }
                  style={{ marginTop: 3 }}
                />
                <span>
                  Tôi xác nhận áp dụng điểm sàn FTS{' '}
                  <strong>≥ {parsedMinFts}/100</strong> cho phiên bản gói vay
                  này. Hồ sơ dưới điểm sàn vẫn được nộp và chuyển sang xét duyệt
                  ngoại lệ thủ công.
                </span>
              </label>
            )}
          </div>
        )}

        {/* STEP 4: Chế độ giải ngân */}
        {step === 4 && (
          <div className="ft-stack-md" data-wizard-step="4">
            <div>
              <h3 className="ft-loan-wizard-step-heading">
                Bước 4/5 — Chọn chế độ giải ngân
              </h3>
              <p
                style={{
                  margin: '4px 0 0',
                  fontSize: '0.875rem',
                  color: 'var(--ft-text-secondary)',
                }}
              >
                Mặc định mọi gói vay ở chế độ <strong>Thủ công (MANUAL)</strong>.
                Chế độ <strong>Tự động (AUTO)</strong> chỉ kích hoạt sau khi tổ
                chức xác nhận ủy quyền chính sách <code>{POLICY_VERSION}</code>.
              </p>
            </div>

            <div className="ft-grid ft-grid-2">
              <button
                type="button"
                onClick={() => handleSelectDisbursementMode('MANUAL')}
                style={{
                  textAlign: 'left',
                  padding: '16px',
                  borderRadius: 10,
                  border:
                    disbursementMode === 'MANUAL'
                      ? '2px solid var(--ft-primary)'
                      : '1px solid var(--ft-border)',
                  background:
                    disbursementMode === 'MANUAL'
                      ? 'rgba(4, 120, 87, 0.06)'
                      : '#ffffff',
                  cursor: 'pointer',
                }}
              >
                <div className="ft-row-between">
                  <strong>Thủ công (MANUAL)</strong>
                  <Badge
                    tone={disbursementMode === 'MANUAL' ? 'success' : 'neutral'}
                  >
                    {disbursementMode === 'MANUAL' ? 'Đang chọn' : 'Mặc định'}
                  </Badge>
                </div>
                <p
                  style={{
                    margin: '8px 0 0',
                    fontSize: '0.8125rem',
                    color: 'var(--ft-text-secondary)',
                    lineHeight: 1.5,
                  }}
                >
                  Sau khi FinTrust hoàn tất phân tích & bàn giao, Chủ tổ chức,
                  Quản lý hoặc Nhân viên được phân công xem báo cáo PDF và quyết
                  định Đồng ý / Từ chối trước khi giải ngân.
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleSelectDisbursementMode('AUTO')}
                style={{
                  textAlign: 'left',
                  padding: '16px',
                  borderRadius: 10,
                  border:
                    disbursementMode === 'AUTO'
                      ? '2px solid var(--ft-primary)'
                      : '1px solid var(--ft-border)',
                  background:
                    disbursementMode === 'AUTO'
                      ? 'rgba(4, 120, 87, 0.06)'
                      : '#ffffff',
                  cursor: 'pointer',
                }}
              >
                <div className="ft-row-between">
                  <strong>Tự động (AUTO)</strong>
                  <Badge
                    tone={disbursementMode === 'AUTO' ? 'success' : 'info'}
                  >
                    {disbursementMode === 'AUTO'
                      ? 'Đã ủy quyền'
                      : 'Cần xác nhận ủy quyền'}
                  </Badge>
                </div>
                <p
                  style={{
                    margin: '8px 0 0',
                    fontSize: '0.8125rem',
                    color: 'var(--ft-text-secondary)',
                    lineHeight: 1.5,
                  }}
                >
                  Tổ chức ủy quyền cho cả <strong>Smart Contract</strong> và{' '}
                  <strong>FinTrust Admin</strong> tự động chấp thuận bàn giao
                  (<code>BANK_DELEGATION</code>) khi hồ sơ đạt tiêu chuẩn. Nhân
                  sự tổ chức chỉ theo dõi, không cần thao tác duyệt từng hồ sơ.
                </p>
              </button>
            </div>

            {showAutoConsentModal && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Xác nhận ủy quyền giải ngân tự động"
                className="ft-stack-sm"
                style={{
                  padding: '18px',
                  borderRadius: 12,
                  border: '2px solid var(--ft-warning, #f59e0b)',
                  background: 'rgba(245, 158, 11, 0.06)',
                }}
              >
                <div className="ft-row-between">
                  <div className="ft-row" style={{ gap: 8 }}>
                    <ShieldCheck
                      size={18}
                      color="var(--ft-warning, #d97706)"
                      aria-hidden="true"
                    />
                    <strong>
                      Xác nhận chính sách ủy quyền Giải ngân tự động (
                      {POLICY_VERSION})
                    </strong>
                  </div>
                  <button
                    type="button"
                    aria-label="Đóng panel ủy quyền tự động"
                    onClick={handleCancelAutoConsent}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      padding: 4,
                    }}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>
                <p
                  style={{
                    margin: 0,
                    fontSize: '0.875rem',
                    lineHeight: 1.6,
                  }}
                >
                  Khi chọn chế độ <strong>Tự động (AUTO)</strong>, tổ chức cho
                  vay đồng ý ủy quyền đồng thời cho:
                </p>
                <ul
                  style={{
                    margin: 0,
                    paddingLeft: 20,
                    fontSize: '0.8125rem',
                    lineHeight: 1.6,
                  }}
                >
                  <li>
                    <strong>Smart Contract ({maxProjectedDtiInput.trim() ? 'lending-rules-v2' : 'lending-rules-v1'})</strong> · Tự động
                    ghi nhận chấp thuận của tổ chức khi hồ sơ vượt điểm sàn và
                    đạt toàn bộ quy tắc đã khóa (TH1).
                  </li>
                  <li>
                    <strong>FinTrust Admin:</strong> Được phép xem xét ngoại lệ
                    (TH2 / TH3) và thực hiện bàn giao tự động theo chính sách{' '}
                    <code>{POLICY_VERSION}</code>.
                  </li>
                </ul>
                <p
                  style={{
                    margin: 0,
                    fontSize: '0.8125rem',
                    color: 'var(--ft-text-secondary)',
                  }}
                >
                  Nếu bạn đóng hộp thoại này mà không xác nhận, gói vay sẽ giữ
                  nguyên chế độ <strong>Thủ công (MANUAL)</strong>.
                </p>
                <div className="ft-row" style={{ gap: 10 }}>
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    onClick={handleConfirmAutoConsent}
                  >
                    Xác nhận ủy quyền Contract & Admin
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={handleCancelAutoConsent}
                  >
                    Hủy (giữ Thủ công)
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 5: Xác nhận & Công bố */}
        {step === 5 && (
          <div className="ft-stack-md" data-wizard-step="5">
            <h3 className="ft-loan-wizard-step-heading">
              Bước 5/5 — Xem lại toàn bộ chính sách & Công bố
            </h3>

            <div
              className="ft-grid ft-grid-2"
              style={{
                padding: '14px 16px',
                borderRadius: 10,
                border: '1px solid var(--ft-border)',
                background: 'var(--ft-bg-subtle)',
                fontSize: '0.875rem',
              }}
            >
              <div>
                <strong>Tên gói:</strong> {name.trim() || '—'}
              </div>
              <div>
                <strong>Loại sản phẩm:</strong> {productType.trim() || 'Mặc định'}
              </div>
              <div>
                <strong>Hạn mức:</strong> {formatVnd(Number(minAmountVnd) || 0)}{' '}
                – {formatVnd(Number(maxAmountVnd) || 0)}
              </div>
              <div>
                <strong>Kỳ hạn & Lãi suất:</strong> {minTermMonths}–
                {maxTermMonths} tháng · {annualInterestPct}%/năm
              </div>
              <div>
                <strong>Trả nợ:</strong> {REPAYMENT_LABELS[repaymentMethod]}
              </div>
              <div>
                <strong>Điểm sàn FTS:</strong>{' '}
                {formatMinFtsLabel(
                  hasMinFts && isMinFtsValid ? parsedMinFts : null,
                )}
              </div>
              <div>
                <strong>DTI dự kiến tối đa</strong> · {maxProjectedDtiInput.trim() ? `${maxProjectedDtiInput.trim()}%` : 'Không áp dụng'}
              </div>
              <div>
                <strong>Chế độ giải ngân:</strong>{' '}
                {disbursementMode === 'AUTO'
                  ? 'Tự động (AUTO · Ủy quyền Contract & Admin)'
                  : 'Thủ công (MANUAL)'}
              </div>
              <div>
                <strong>Phiên bản chính sách:</strong>{' '}
                <code>{POLICY_VERSION}</code>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <strong>Kỳ vọng:</strong> {expectations.trim() || 'Không ghi chú'}
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <strong>Điều kiện công khai:</strong>{' '}
                {conditions.trim() || 'Không ghi chú'}
              </div>
            </div>

            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                padding: '12px 14px',
                borderRadius: 8,
                border: '1px solid var(--ft-border)',
                background: '#ffffff',
                cursor: 'pointer',
                fontSize: '0.875rem',
              }}
            >
              <input
                type="checkbox"
                checked={policyAccepted}
                onChange={(e) => setPolicyAccepted(e.target.checked)}
                style={{ marginTop: 3 }}
              />
              <span>
                Tôi đã kiểm tra toàn bộ thông số gói, điểm sàn FTS, quy tắc
                thẩm định và đồng ý đóng băng chính sách phiên bản{' '}
                <code>{POLICY_VERSION}</code> khi công bố gói vay lên FinTrust.
              </span>
            </label>
          </div>
        )}

        {formError && (
          <div className="ft-alert ft-alert-danger" role="alert">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        {/* Wizard Footer Navigation */}
        <div
          className="ft-row-between"
          style={{
            paddingTop: 12,
            borderTop: '1px solid var(--ft-border)',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <Button
            type="button"
            variant="secondary"
            disabled={step === 1}
            onClick={handlePrevStep}
          >
            <ArrowLeft size={15} aria-hidden="true" />
            Quay lại
          </Button>

          <div className="ft-row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {step < 5 ? (
              <Button
                type="button"
                variant="primary"
                onClick={handleNextStep}
              >
                Tiếp tục
                <ArrowRight size={15} aria-hidden="true" />
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={submitting || publishingId !== null}
                  onClick={() => void handleSaveDraft()}
                >
                  {submitting ? 'Đang lưu...' : 'Chỉ lưu bản nháp'}
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  disabled={submitting || publishingId !== null}
                  onClick={() => void handleSaveAndPublish()}
                >
                  <UploadCloud size={15} aria-hidden="true" />
                  {publishingId ? 'Đang công bố...' : 'Xác nhận & Công bố gói'}
                </Button>
              </>
            )}
          </div>
        </div>
      </section>

      {lastPublished && (
        <div className="ft-alert ft-alert-success" role="status">
          <CheckCircle2 size={16} aria-hidden="true" />
          <span>
            Gói <strong>{lastPublished.name}</strong> đã công bố thành công.{' '}
            <Link to={`/packages/${lastPublished.id}`}>
              Xem trên Marketplace <ExternalLink size={12} aria-hidden="true" />
            </Link>
          </span>
        </div>
      )}

      {publishError && (
        <div className="ft-alert ft-alert-danger" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{publishError}</span>
        </div>
      )}

      {/* Inspected Policy Modal/Panel */}
      {inspectedPolicy && (
        <section
          className="ft-card ft-card-pad ft-stack-sm"
          aria-label="Chi tiết chính sách đã đóng băng"
          style={{ border: '1.5px solid var(--ft-primary)' }}
        >
          <div className="ft-row-between">
            <div className="ft-row" style={{ gap: 8 }}>
              <Layers size={16} color="var(--ft-primary)" aria-hidden="true" />
              <strong>
                Chính sách đã đóng băng · v{inspectedPolicy.version} (
                <code>{inspectedPolicy.policyVersion}</code>)
              </strong>
              <Badge
                tone={
                  inspectedPolicy.syncStatus === 'SYNCED'
                    ? 'success'
                    : inspectedPolicy.syncStatus === 'RETRY'
                      ? 'danger'
                      : 'warning'
                }
              >
                {`Đồng bộ: ${inspectedPolicy.syncStatus}`}
              </Badge>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setInspectedPolicy(null)}
            >
              Đóng
            </Button>
          </div>
          <div
            className="ft-grid ft-grid-2"
            style={{ fontSize: '0.8125rem' }}
          >
            <div>
              <strong>Policy ID:</strong> <code>{inspectedPolicy.id}</code>
            </div>
            <div>
              <strong>Điểm sàn FTS:</strong>{' '}
              {formatMinFtsLabel(inspectedPolicy.minFts)}
            </div>
            <div>
              <strong>DTI dự kiến tối đa</strong> · {inspectedPolicy.rules.maxProjectedDtiBps == null
                ? 'Không áp dụng' : `${(inspectedPolicy.rules.maxProjectedDtiBps / 100).toLocaleString('vi-VN')}%`}
            </div>
            <div>
              <strong>Giải ngân:</strong> {inspectedPolicy.disbursementMode}{' '}
              {inspectedPolicy.automaticDelegationAccepted
                ? '(Đã ủy quyền Contract & Admin)'
                : ''}
            </div>
            <div>
              <strong>Thời điểm khóa:</strong>{' '}
              {inspectedPolicy.confirmedAt
                ? new Date(inspectedPolicy.confirmedAt).toLocaleString('vi-VN')
                : 'Chưa khóa'}
            </div>
          </div>
        </section>
      )}

      {/* Managed Versions List */}
      <section className="ft-card ft-card-pad ft-stack-md">
        <div className="ft-row-between">
          <div className="ft-row" style={{ gap: 8 }}>
            <Package size={18} color="var(--ft-primary)" aria-hidden="true" />
            <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
              Danh sách phiên bản gói vay ({versions.length})
            </h2>
          </div>
          <Button
            size="sm"
            variant="secondary"
            disabled={loading}
            onClick={reload}
          >
            <RefreshCw size={14} aria-hidden="true" />
            Làm mới
          </Button>
        </div>

        {loadError && (
          <div className="ft-alert ft-alert-danger" role="alert">
            {loadError}
          </div>
        )}

        {loading && !cached ? (
          <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
            Đang tải danh sách phiên bản gói vay...
          </p>
        ) : versions.length === 0 ? (
          <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
            Chưa có phiên bản gói vay nào. Hãy hoàn thành trình tạo 5 bước ở
            trên để lưu bản nháp hoặc công bố gói đầu tiên.
          </p>
        ) : (
          <div className="ft-stack-md">
            {/* Pending Policy Sync */}
            {pendingSync.length > 0 && (
              <div className="ft-stack-xs">
                <h3 style={{ margin: 0, fontSize: '0.9375rem' }}>
                  Đang đồng bộ chính sách ({pendingSync.length})
                </h3>
                {pendingSync.map((v) => (
                  <div
                    key={v.packageVersionId}
                    className="ft-row-between"
                    style={{
                      padding: '12px 14px',
                      borderRadius: 10,
                      border: '1px solid var(--ft-warning)',
                      background: 'rgba(245, 158, 11, 0.06)',
                      flexWrap: 'wrap',
                      gap: 10,
                    }}
                  >
                    <div>
                      <strong>
                        {v.name} (v{v.versionNumber})
                      </strong>
                      <div
                        style={{
                          fontSize: '0.8125rem',
                          color: 'var(--ft-text-secondary)',
                        }}
                      >
                        {formatMinFtsLabel(v.minFts)} ·{' '}
                        {v.disbursementMode === 'AUTO'
                          ? 'Giải ngân tự động'
                          : 'Giải ngân thủ công'}
                      </div>
                    </div>
                    <Badge tone="warning">
                      {`PENDING_POLICY_SYNC (${v.policySyncStatus ?? 'PENDING'})`}
                    </Badge>
                  </div>
                ))}
              </div>
            )}

            {/* Published */}
            <div className="ft-stack-xs">
              <h3 style={{ margin: 0, fontSize: '0.9375rem' }}>
                Đang công bố ({published.length})
              </h3>
              {published.length === 0 ? (
                <p
                  style={{
                    margin: 0,
                    fontSize: '0.875rem',
                    color: 'var(--ft-text-secondary)',
                  }}
                >
                  Chưa có gói vay nào đang mở công khai.
                </p>
              ) : (
                published.map((v) => (
                  <div
                    key={v.packageVersionId}
                    className="ft-row-between"
                    style={{
                      padding: '12px 14px',
                      borderRadius: 10,
                      border: '1px solid var(--ft-border)',
                      background: '#ffffff',
                      flexWrap: 'wrap',
                      gap: 10,
                    }}
                  >
                    <div className="ft-stack-xs" style={{ gap: 4 }}>
                      <div
                        className="ft-row"
                        style={{ gap: 8, flexWrap: 'wrap' }}
                      >
                        <strong>
                          {v.name} (v{v.versionNumber})
                        </strong>
                        <Badge tone="success">Đang công bố</Badge>
                        <Badge
                          tone={
                            v.disbursementMode === 'AUTO' ? 'info' : 'neutral'
                          }
                        >
                          {v.disbursementMode === 'AUTO'
                            ? 'Giải ngân tự động'
                            : 'Giải ngân thủ công'}
                        </Badge>
                        {v.policySyncStatus && (
                          <Badge
                            tone={
                              v.policySyncStatus === 'SYNCED'
                                ? 'success'
                                : 'warning'
                            }
                          >
                            {`Policy: ${v.policySyncStatus}`}
                          </Badge>
                        )}
                      </div>
                      <div
                        style={{
                          fontSize: '0.8125rem',
                          color: 'var(--ft-text-secondary)',
                        }}
                      >
                        {formatVnd(v.minAmountVnd)} – {formatVnd(v.maxAmountVnd)}{' '}
                        · {v.minTermMonths}–{v.maxTermMonths} tháng ·{' '}
                        {v.annualInterestPct}%/năm · FTS:{' '}
                        {formatMinFtsLabel(v.minFts)}
                      </div>
                    </div>

                    <div
                      className="ft-row"
                      style={{ gap: 6, flexWrap: 'wrap' }}
                    >
                      <Link
                        to={`/packages/${v.id}`}
                        className="ft-btn ft-btn-ghost ft-btn-sm"
                      >
                        Xem công khai
                      </Link>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={policyLoadingId === v.packageVersionId}
                        onClick={() =>
                          void handleInspectPolicy(v.packageVersionId)
                        }
                      >
                        Xem Policy
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => populateFromVersion(v, 'NEW_VERSION')}
                      >
                        Tạo phiên bản mới
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={hidingId === v.packageVersionId}
                        onClick={() => void handleHideVersion(v)}
                      >
                        <EyeOff size={14} aria-hidden="true" />
                        {hidingId === v.packageVersionId
                          ? 'Đang ẩn...'
                          : 'Ẩn gói'}
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Drafts */}
            {drafts.length > 0 && (
              <div className="ft-stack-xs">
                <h3 style={{ margin: 0, fontSize: '0.9375rem' }}>
                  Bản nháp ({drafts.length})
                </h3>
                {drafts.map((v) => (
                  <div
                    key={v.packageVersionId}
                    className="ft-row-between"
                    style={{
                      padding: '12px 14px',
                      borderRadius: 10,
                      border: '1px solid var(--ft-border)',
                      background: 'var(--ft-bg-subtle)',
                      flexWrap: 'wrap',
                      gap: 10,
                    }}
                  >
                    <div>
                      <div
                        className="ft-row"
                        style={{ gap: 8, flexWrap: 'wrap' }}
                      >
                        <strong>
                          {v.name} (v{v.versionNumber})
                        </strong>
                        <Badge tone="neutral">DRAFT</Badge>
                        <Badge tone="info">
                          {v.disbursementMode === 'AUTO' ? 'AUTO' : 'MANUAL'}
                        </Badge>
                      </div>
                      <div
                        style={{
                          fontSize: '0.8125rem',
                          color: 'var(--ft-text-secondary)',
                        }}
                      >
                        {formatVnd(v.minAmountVnd)} – {formatVnd(v.maxAmountVnd)}{' '}
                        · {v.annualInterestPct}%/năm · FTS:{' '}
                        {formatMinFtsLabel(v.minFts)}
                      </div>
                    </div>
                    <div className="ft-row" style={{ gap: 6 }}>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => populateFromVersion(v, 'EDIT_DRAFT')}
                      >
                        Chỉnh sửa nháp
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={publishingId === v.packageVersionId}
                        onClick={() => void handlePublishExistingDraft(v)}
                      >
                        <UploadCloud size={14} aria-hidden="true" />
                        {publishingId === v.packageVersionId
                          ? 'Đang công bố...'
                          : 'Công bố phiên bản'}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Archived (Hidden / Superseded / Withdrawn) */}
            {archived.length > 0 && (
              <div className="ft-stack-xs">
                <div className="ft-row" style={{ gap: 6 }}>
                  <History size={15} aria-hidden="true" />
                  <h3 style={{ margin: 0, fontSize: '0.9375rem' }}>
                    Đã ẩn / Thay thế ({archived.length})
                  </h3>
                </div>
                {archived.map((v) => (
                  <div
                    key={v.packageVersionId}
                    className="ft-row-between"
                    style={{
                      padding: '10px 14px',
                      borderRadius: 10,
                      border: '1px solid var(--ft-border)',
                      opacity: 0.85,
                      flexWrap: 'wrap',
                      gap: 10,
                    }}
                  >
                    <div>
                      <strong>
                        {v.name} (v{v.versionNumber})
                      </strong>{' '}
                      <Badge tone="neutral">{v.status}</Badge>
                      <div
                        style={{
                          fontSize: '0.8125rem',
                          color: 'var(--ft-text-secondary)',
                        }}
                      >
                        {formatVnd(v.minAmountVnd)} – {formatVnd(v.maxAmountVnd)}{' '}
                        · FTS: {formatMinFtsLabel(v.minFts)}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => populateFromVersion(v, 'NEW_VERSION')}
                    >
                      Tạo phiên bản mới
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
