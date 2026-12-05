// Format-independent text. Replace this module when the approved text arrives.
export const reportTemplateVersion = 'fintrust-demo-template.1';

export function reportTemplate({ application, versionNumber, generatedAt }) {
  const amount = new Intl.NumberFormat('en-US').format(application.amountVnd);
  return {
    title: 'FinTrust | Simulated loan assessment',
    sections: [
      {
        heading: 'REPORT REFERENCE',
        lines: [
          `Application code: ${application.id}`,
          `Generated at (UTC): ${generatedAt.toISOString()}`,
          `Report PDF version: ${versionNumber}`,
          `Package version ID: ${application.packageVersionId}`
        ]
      },
      {
        heading: 'LOAN SUMMARY',
        lines: [`Requested amount: ${amount} VND`, `Requested term: ${application.termMonths} months`]
      },
      {
        heading: 'SIMULATED ANALYSIS',
        lines: [
          'The demo submission met the configured prerequisites at intake.',
          'The application requires a manual FinTrust review.',
          'This simulation is advisory and does not authorize a loan or payout.'
        ]
      }
    ],
    footer: 'FINTRUST DEMO | SYNTHETIC DATA | 1 / 1'
  };
}
