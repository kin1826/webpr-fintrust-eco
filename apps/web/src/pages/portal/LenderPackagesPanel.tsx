import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  EyeOff,
  ExternalLink,
  FilePlus2,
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
  V2FhsFloorSuggestion,
  V2ManagedPackageVersion,
  V2PackagePolicy,
  V2PackagePolicyRules,
  V2PackageVersionInput,
  V2PublicPackage,
  V2RepaymentMethod,
} from '../../types/v2Phase04';
import {
  formatMinFhsLabel,
  getFhsBand,
  getFloorSourceLabel,
} from '../../utils/fhsFloor';
import { formatVnd } from '../../utils/format';

const POLICY_VERSION = 'LENDING-DEMO-POLICY-1';

const REPAYMENT_LABELS: Record<V2RepaymentMethod, string> = {
  AMORTIZED_FIXED: 'Trả góp đều hàng tháng',
  EQUAL_PRINCIPAL: 'Trả gốc đều, lãi giảm dần',
};

const WIZARD_STEPS = [
  { id: 1, title: 'Thông tin gói', short: 'Thông tin' },
  { id: 2, title: 'Kỳ vọng & Quy tắc', short: 'Kỳ vọng' },
  { id: 3, title: 'Điểm sàn FHS', short: 'Điểm sàn' },
  { id: 4, title: 'Chế độ giải ngân', short: 'Giải ngân' },
  { id: 5, title: 'Xác nhận & Công bố', short: 'Xác nhận' },
] as const;

type WizardStepId = (typeof WIZARD_STEPS)[number]['id'];
type FloorMode = 'MANUAL' | 'AI';

interface FloorConfirmationState {
  confirmed: boolean;
  paramsKey: string;
  minFhsValue: string;
}

function parseOptionalInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? Math.round(n) : null;
}

export function LenderPackagesPanel() {
  const { pushToast } = useToast();
  const { packageId: routePackageId } = useParams();

  const [versions, setVersions] = useState<V2ManagedPackageVersion[]>([]);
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
  const [maxActiveOverdueDaysInput, setMaxActiveOverdueDaysInput] =
    useState('0');
  const [maxLateInstallmentsInput, setMaxLateInstallmentsInput] =
    useState('1');

  // Step 3 — Điểm sàn FHS
  const [floorMode, setFloorMode] = useState<FloorMode>('MANUAL');
  const [showFormulaPanel, setShowFormulaPanel] = useState(false);
  const [minFhsInput, setMinFhsInput] = useState('');
  const [suggestion, setSuggestion] = useState<V2FhsFloorSuggestion | null>(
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

  useEffect(() => {
    if (routePackageId) {
      setTargetPackageId(routePackageId);
    }
  }, [routePackageId]);

  useEffect(() => {
    let active = true;
    void v2Phase04Client.lender.listPackageVersions().then((res) => {
      if (!active) return;
      if (res.ok) {
        setVersions(res.data);
        setLoadError('');
      } else {
        setLoadError(res.error.message);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [reloadTick]);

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

  const trimmedMinFhs = minFhsInput.trim();
  const hasMinFhs = trimmedMinFhs !== '';
  const parsedMinFhs = hasMinFhs ? Number(trimmedMinFhs) : null;
  const isMinFhsValid =
    !hasMinFhs ||
    (parsedMinFhs !== null &&
      Number.isInteger(parsedMinFhs) &&
      parsedMinFhs >= 0 &&
      parsedMinFhs <= 100);
  const isFloorConfirmed = Boolean(
    confirmationState?.confirmed &&
      confirmationState.paramsKey === currentPackageParamsKey &&
      confirmationState.minFhsValue === trimmedMinFhs,
  );
  const isEditedFromSuggestion = Boolean(
    suggestion &&
      !isSuggestionStale &&
      hasMinFhs &&
      parsedMinFhs !== suggestion.suggestedMinFhs,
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
    setMaxActiveOverdueDaysInput('0');
    setMaxLateInstallmentsInput('1');
    setFloorMode('MANUAL');
    setShowFormulaPanel(false);
    setMinFhsInput('');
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
    setMinFhsInput(pkg.minFhs != null ? String(pkg.minFhs) : '');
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
    const result = await v2Phase04Client.lender.suggestFhsFloor(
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
    setMinFhsInput(String(result.data.suggestedMinFhs));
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
    if (current === 3 && hasMinFhs) {
      if (!isMinFhsValid || parsedMinFhs === null) {
        return 'Điểm sàn FHS phải là số nguyên từ 0 đến 100.';
      }
      if (!isFloorConfirmed) {
        return isSuggestionStale
          ? 'Thông số gói vay hoặc kỳ vọng đã thay đổi sau khi lấy gợi ý điểm sàn. Vui lòng bấm Gợi ý điểm sàn lại hoặc bỏ gợi ý cũ và xác nhận ngưỡng thủ công.'
          : 'Vui lòng đánh dấu xác nhận điểm sàn FHS trước khi sang bước tiếp theo.';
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

    if (hasMinFhs) {
      if (!isMinFhsValid || parsedMinFhs === null) {
        return {
          ok: false,
          error: 'Điểm sàn FHS phải là số nguyên từ 0 đến 100.',
        };
      }
      if (!isFloorConfirmed) {
        return {
          ok: false,
          error: isSuggestionStale
            ? 'Thông số gói vay đã thay đổi sau khi lấy gợi ý điểm sàn. Vui lòng lấy gợi ý lại hoặc xác nhận ngưỡng thủ công trước khi lưu.'
            : 'Vui lòng xác nhận điểm sàn FHS trước khi lưu bản nháp.',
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
      minFhs: hasMinFhs && parsedMinFhs !== null ? parsedMinFhs : null,
      disbursementMode,
      rules: buildRulesPayload(),
    };

    if (hasMinFhs && parsedMinFhs !== null) {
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
      if (result.error.code === 'FHS_SUGGESTION_STALE') {
        setConfirmationState(null);
      }
      setFormError(result.error.message);
      return null;
    }

    createIdemRef.current = null;
    setEditingDraftId(result.data.packageVersionId);
    return result.data;
  };

  const handleSaveDraft = async () => {
    const saved = await saveDraftInternal();
    if (!saved) return;
    pushToast(
      `Đã lưu bản nháp phiên bản v${saved.versionNumber} (${saved.packageVersionId}).`,
      'success',
    );
    reload();
  };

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
    hasMinFhs && isMinFhsValid && parsedMinFhs !== null
      ? getFhsBand(parsedMinFhs)
      : null;

  const progressPct = Math.round((step / WIZARD_STEPS.length) * 100);

  return (
    <div className="ft-stack-lg">
      {/* 5-Step Package Creation Wizard */}
      <section
        className="ft-card ft-card-pad ft-stack-md"
        aria-label="Trình tạo gói vay 5 bước"
      >
        <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="ft-row" style={{ gap: 8 }}>
            <FilePlus2 size={18} color="var(--ft-primary)" aria-hidden="true" />
            <div>
              <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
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
              disabled={submitting}
              onClick={() => void handleSaveDraft()}
            >
              {submitting ? 'Đang lưu...' : 'Lưu bản nháp'}
            </Button>
          </div>
        </div>

        {/* Progress Bar & Step Tabs */}
        <div className="ft-stack-xs">
          <div
            role="progressbar"
            aria-valuenow={step}
            aria-valuemin={1}
            aria-valuemax={5}
            aria-label={`Bước ${step} trên 5`}
            style={{
              height: 6,
              borderRadius: 999,
              background: 'var(--ft-border)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${progressPct}%`,
                height: '100%',
                background: 'var(--ft-primary)',
                transition: 'width 200ms ease',
              }}
            />
          </div>
          <div
            role="tablist"
            aria-label="Các bước tạo gói vay"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
              gap: 8,
            }}
          >
            {WIZARD_STEPS.map((item) => {
              const active = step === item.id;
              const completed = step > item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    if (item.id <= step) {
                      setFormError('');
                      setStep(item.id);
                    } else {
                      const err = validateStepBeforeAdvance(step);
                      if (err) {
                        setFormError(err);
                      } else {
                        setFormError('');
                        setStep(item.id);
                      }
                    }
                  }}
                  style={{
                    textAlign: 'left',
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: active
                      ? '1.5px solid var(--ft-primary)'
                      : '1px solid var(--ft-border)',
                    background: active
                      ? 'rgba(4, 120, 87, 0.08)'
                      : completed
                        ? 'var(--ft-bg-subtle)'
                        : '#ffffff',
                    cursor: 'pointer',
                    fontSize: '0.8125rem',
                    fontWeight: active ? 600 : 500,
                    color: active
                      ? 'var(--ft-primary-dark, #047857)'
                      : 'var(--ft-text-primary)',
                  }}
                >
                  <span style={{ opacity: 0.7, marginRight: 6 }}>
                    {completed ? '✓' : `${item.id}.`}
                  </span>
                  {item.short}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Compact Policy Summary Strip (always visible across steps) */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '10px 14px',
            borderRadius: 8,
            background: 'var(--ft-bg-subtle)',
            border: '1px solid var(--ft-border)',
            fontSize: '0.8125rem',
          }}
        >
          <div className="ft-row" style={{ gap: 12, flexWrap: 'wrap' }}>
            <span>
              <strong>Điểm sàn sức khỏe tài chính (FHS):</strong>{' '}
              {formatMinFhsLabel(
                hasMinFhs && isMinFhsValid ? parsedMinFhs : null,
              )}
            </span>
            <span>
              <strong>Giải ngân:</strong>{' '}
              {disbursementMode === 'AUTO' ? 'Tự động (AUTO)' : 'Thủ công (MANUAL)'}
            </span>
            {isSuggestionStale && (
              <Badge tone="warning">Gợi ý điểm sàn đã cũ</Badge>
            )}
          </div>
          {step !== 3 && (
            <button
              type="button"
              className="ft-btn ft-btn-ghost ft-btn-sm"
              onClick={() => setStep(3)}
            >
              <Sparkles size={14} aria-hidden="true" />
              Gợi ý điểm sàn
            </button>
          )}
        </div>

        {/* STEP 1: Thông tin gói */}
        {step === 1 && (
          <div className="ft-stack-md" data-wizard-step="1">
            <h3 style={{ margin: 0, fontSize: '1rem' }}>
              Bước 1/5 — Thông tin cơ bản của gói vay
            </h3>
            <div className="ft-grid ft-grid-2">
              <FormField label="Tên gói vay" required>
                {(props) => (
                  <input
                    {...props}
                    type="text"
                    className="ft-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ví dụ: FinTrust Demo Hải Đăng"
                  />
                )}
              </FormField>

              <FormField
                label="Loại gói vay (tùy chọn)"
                helpText="Ví dụ: Tín chấp, Tiêu dùng, Vốn lưu động."
              >
                {(props) => (
                  <input
                    {...props}
                    type="text"
                    className="ft-input"
                    value={productType}
                    onChange={(e) => setProductType(e.target.value)}
                    placeholder="Tín chấp"
                  />
                )}
              </FormField>

              <FormField label="Lãi suất năm (%/năm)" required>
                {(props) => (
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
                )}
              </FormField>

              <FormField label="Phương thức trả nợ" required>
                {(props) => (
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
                )}
              </FormField>

              <FormField label="Hạn mức tối thiểu (VND)" required>
                {(props) => (
                  <input
                    {...props}
                    type="number"
                    min="1000000"
                    step="1000000"
                    className="ft-input"
                    value={minAmountVnd}
                    onChange={(e) => setMinAmountVnd(e.target.value)}
                  />
                )}
              </FormField>

              <FormField label="Hạn mức tối đa (VND)" required>
                {(props) => (
                  <input
                    {...props}
                    type="number"
                    min="1000000"
                    step="1000000"
                    className="ft-input"
                    value={maxAmountVnd}
                    onChange={(e) => setMaxAmountVnd(e.target.value)}
                  />
                )}
              </FormField>

              <FormField label="Kỳ hạn tối thiểu (tháng)" required>
                {(props) => (
                  <input
                    {...props}
                    type="number"
                    min="1"
                    className="ft-input"
                    value={minTermMonths}
                    onChange={(e) => setMinTermMonths(e.target.value)}
                  />
                )}
              </FormField>

              <FormField label="Kỳ hạn tối đa (tháng)" required>
                {(props) => (
                  <input
                    {...props}
                    type="number"
                    min="1"
                    className="ft-input"
                    value={maxTermMonths}
                    onChange={(e) => setMaxTermMonths(e.target.value)}
                  />
                )}
              </FormField>
            </div>

            <FormField
              label="Điều kiện và mô tả ngắn (tùy chọn)"
              helpText="Hiển thị trên Marketplace công khai để người vay nắm rõ yêu cầu."
            >
              {(props) => (
                <textarea
                  {...props}
                  rows={2}
                  className="ft-textarea"
                  value={conditions}
                  onChange={(e) => setConditions(e.target.value)}
                  placeholder="Ví dụ: Có thu nhập ổn định qua tài khoản ngân hàng, không có nợ quá hạn."
                />
              )}
            </FormField>
          </div>
        )}

        {/* STEP 2: Kỳ vọng & Quy tắc */}
        {step === 2 && (
          <div className="ft-stack-md" data-wizard-step="2">
            <div>
              <h3 style={{ margin: 0, fontSize: '1rem' }}>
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

        {/* STEP 3: Điểm sàn FHS */}
        {step === 3 && (
          <div className="ft-stack-md" data-wizard-step="3">
            <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div className="ft-row" style={{ gap: 8 }}>
                <Gauge size={18} color="var(--ft-primary)" aria-hidden="true" />
                <h3 style={{ margin: 0, fontSize: '1rem' }}>
                  Bước 3/5 — Điểm sàn sức khỏe tài chính (FHS)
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
                  ? 'Ẩn công thức FHS-DEMO-5-V1'
                  : 'Xem công thức FHS-DEMO-5-V1'}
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
                aria-label="Bảng công thức FHS-DEMO-5-V1"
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
                    Công thức tính điểm FHS (`FHS-DEMO-5-V1`)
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
                  <li>
                    <strong>Nghĩa vụ trả nợ ước tính:</strong>{' '}
                    <code>
                      estimatedPayment = ceil(dư nợ còn lại / số tháng còn lại)
                    </code>{' '}
                    (bằng 0 nếu không có dư nợ).
                  </li>
                  <li>
                    <strong>Dòng tiền (70%):</strong>{' '}
                    <code>
                      cashFlow = clamp(floor(200 × max(thu nhập − chi tiêu thiết
                      yếu − estimatedPayment, 0) / thu nhập), 0, 100)
                    </code>
                  </li>
                  <li>
                    <strong>Khả năng trả nợ (30%):</strong>{' '}
                    <code>
                      repaymentCapacity = clamp(100 − floor(200 ×
                      estimatedPayment / thu nhập), 0, 100)
                    </code>
                  </li>
                  <li>
                    <strong>Điểm tổng hợp:</strong>{' '}
                    <code>
                      FHS = floor((7 × cashFlow + 3 × repaymentCapacity + 5) /
                      10)
                    </code>
                  </li>
                  <li>
                    <strong>3 thành phần mở rộng:</strong> Tiết kiệm (
                    <code>savings</code>), Dự phòng (<code>reserve</code>), Ổn
                    định thu nhập (<code>incomeStability</code>) được ghi nhận
                    khi có dữ liệu nguồn.
                  </li>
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
                      Điểm sàn gợi ý: {suggestion.suggestedMinFhs}/100
                    </strong>
                    <Badge tone="info">
                      {getFloorSourceLabel(suggestion.source)}
                    </Badge>
                    {isSuggestionStale && (
                      <Badge tone="warning">
                        Đã cũ · cần lấy lại gợi ý (FHS_SUGGESTION_STALE)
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
                label="Điểm sàn FHS áp dụng (0–100, để trống nếu không đặt)"
                helpText={
                  currentFloorBand
                    ? `Phân loại: ${currentFloorBand.label} (${currentFloorBand.range})`
                    : 'Đang để trống: Không đặt điểm sàn.'
                }
                error={
                  hasMinFhs && !isMinFhsValid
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
                    value={minFhsInput}
                    onChange={(e) => {
                      setMinFhsInput(e.target.value);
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
                  {formatMinFhsLabel(
                    hasMinFhs && isMinFhsValid ? parsedMinFhs : null,
                  )}
                </div>
                <div style={{ color: 'var(--ft-text-secondary)' }}>
                  Thang điểm FinTrust: 85–100 Tốt · 70–84 Khá · 50–69 Trung bình
                  · 0–49 Yếu.
                </div>
              </div>
            </div>

            {hasMinFhs && isMinFhsValid && parsedMinFhs !== null && (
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
                            minFhsValue: trimmedMinFhs,
                          }
                        : null,
                    )
                  }
                  style={{ marginTop: 3 }}
                />
                <span>
                  Tôi xác nhận áp dụng điểm sàn FHS{' '}
                  <strong>≥ {parsedMinFhs}/100</strong> cho phiên bản gói vay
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
              <h3 style={{ margin: 0, fontSize: '1rem' }}>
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
                    <strong>Smart Contract (lending-rules-v1):</strong> Tự động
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
            <h3 style={{ margin: 0, fontSize: '1rem' }}>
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
                <strong>Điểm sàn FHS:</strong>{' '}
                {formatMinFhsLabel(
                  hasMinFhs && isMinFhsValid ? parsedMinFhs : null,
                )}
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
                Tôi đã kiểm tra toàn bộ thông số gói, điểm sàn FHS, quy tắc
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
              <strong>Điểm sàn FHS:</strong>{' '}
              {formatMinFhsLabel(inspectedPolicy.minFhs)}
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

        {loading ? (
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
                        {formatMinFhsLabel(v.minFhs)} ·{' '}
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
                        {v.annualInterestPct}%/năm · FHS:{' '}
                        {formatMinFhsLabel(v.minFhs)}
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
                        · {v.annualInterestPct}%/năm · FHS:{' '}
                        {formatMinFhsLabel(v.minFhs)}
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
                        · FHS: {formatMinFhsLabel(v.minFhs)}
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
