import Foundation

enum LoanEstimator {
    /// Calculates fixed-installment amortized monthly estimate matching docs/04-DATA-CONTRACT.md:
    /// A = P * r / (1 - (1 + r)^(-n)), r = annualRateBps / 10000 / 12.
    /// When r == 0, uses P / n. Computes totals from unrounded values, then rounds to VND at output.
    static func estimate(
        amountVnd: Int,
        termMonths: Int,
        annualRateBps: Int
    ) -> Estimate? {
        estimate(
            amountVnd: amountVnd,
            termMonths: termMonths,
            annualInterestPct: Double(annualRateBps) / 100.0,
            repaymentMethod: .amortizedFixed
        )
    }

    static func estimate(
        amountVnd: Int,
        termMonths: Int,
        annualInterestPct: Double,
        repaymentMethod: RepaymentMethod
    ) -> Estimate? {
        guard amountVnd > 0, termMonths > 0, annualInterestPct >= 0 else {
            return nil
        }

        let principal = Double(amountVnd)
        let months = Double(termMonths)
        let monthlyRate = annualInterestPct / 100.0 / 12.0

        switch repaymentMethod {
        case .amortizedFixed:
            let monthlyRaw: Double
            if monthlyRate == 0 {
                monthlyRaw = principal / months
            } else {
                let denominator = 1.0 - pow(1.0 + monthlyRate, -months)
                guard denominator > 0 else { return nil }
                monthlyRaw = principal * monthlyRate / denominator
            }

            let totalPaidRaw = monthlyRaw * months
            let totalInterestRaw = max(0, totalPaidRaw - principal)

            return Estimate(
                monthlyVnd: Int(monthlyRaw.rounded()),
                totalInterestVnd: Int(totalInterestRaw.rounded()),
                totalPaidVnd: Int(totalPaidRaw.rounded())
            )

        case .equalPrincipal:
            let monthlyPrincipal = principal / months
            let firstMonthRaw = monthlyPrincipal + (principal * monthlyRate)
            let totalInterestRaw = max(0, principal * monthlyRate * (months + 1.0) / 2.0)
            let totalPaidRaw = principal + totalInterestRaw

            return Estimate(
                monthlyVnd: Int(firstMonthRaw.rounded()),
                totalInterestVnd: Int(totalInterestRaw.rounded()),
                totalPaidVnd: Int(totalPaidRaw.rounded())
            )
        }
    }

    static func validate(
        amountVnd: Int?,
        termMonths: Int?,
        against terms: PackageTerms
    ) -> [String: String] {
        var errors: [String: String] = [:]

        if let amount = amountVnd {
            if amount < terms.minAmountVnd || amount > terms.maxAmountVnd {
                errors["amountVnd"] = "Số tiền phải từ \(FinTrustFormatters.vnd(terms.minAmountVnd)) đến \(FinTrustFormatters.vnd(terms.maxAmountVnd))."
            }
        } else {
            errors["amountVnd"] = "Vui lòng nhập số tiền vay hợp lệ."
        }

        if let term = termMonths {
            if term < terms.minTermMonths || term > terms.maxTermMonths {
                errors["termMonths"] = "Kỳ hạn phải từ \(terms.minTermMonths) đến \(terms.maxTermMonths) tháng."
            }
        } else {
            errors["termMonths"] = "Vui lòng nhập kỳ hạn hợp lệ."
        }

        return errors
    }
}

