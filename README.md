<!-- Replace this comment with the official FinTrust banner before publishing:
<p align="center"><img src="docs/assets/readme/banner.png" alt="FinTrust — Financial technology for transparent lending" width="100%" /></p>
-->

<h1 align="center">FinTrust</h1>
<p align="center"><strong>Financial Health Assessment · Digital Lending · Verifiable Financial Evidence</strong></p>
<p align="center">A multi-platform lending ecosystem connecting borrowers and financial institutions through financial assessment, policy-driven screening, and blockchain-backed evidence.</p>
<p align="center">Developed at Vietnam–Korea University of Information and Communication Technology (VKU).</p>
<p align="center">
  <img src="https://img.shields.io/badge/Platform-Web%20%7C%20iOS-00664F" alt="Web and iOS" />
  <img src="https://img.shields.io/badge/Backend-Node.js-339933" alt="Node.js" />
  <img src="https://img.shields.io/badge/Database-PostgreSQL-336791" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/Blockchain-Stellar%20Testnet-142638" alt="Stellar Testnet" />
  <img src="https://img.shields.io/badge/Smart%20Contracts-Soroban%20%7C%20Rust-00664F" alt="Soroban and Rust" />
  <img src="https://img.shields.io/badge/Status-MVP%20%2F%20Prototype-EAB308" alt="MVP prototype" />
</p>
<p align="center">
  <a href="https://fintrust.tvbang.io.vn/">Live Demo</a> ·
  <a href="#product-showcase">Product Showcase</a> ·
  <a href="#end-to-end-workflow">How It Works</a> ·
  <a href="#stellar--soroban">Blockchain</a> ·
  <a href="#live-demo--verification">Demo</a> ·
  <a href="#quickstart">Quickstart</a>
</p>

---

## What is FinTrust?

FinTrust is a digital lending platform designed to help borrowers discover suitable loan products and help financial institutions assess applications using structured financial information and explicit lending policies.

Instead of treating loan discovery, financial assessment and application review as disconnected activities, FinTrust connects them into one workflow across a public web marketplace, a borrower iOS app, an administration portal and a lender portal.

Its central idea is to make the basis of a lending assessment more transparent and its supporting evidence more verifiable. FinTrust combines off-chain financial processing with selected Soroban smart-contract functions, keeping sensitive information outside the public blockchain.

**FinTrust supports lending decisions; it is not a bank, a credit bureau, a custodian of lender capital, or a guarantee of loan approval.** The lender remains responsible for the final credit decision.

| Problem | FinTrust's approach |
| --- | --- |
| Loan products are difficult to compare | A public marketplace for exploring loan terms and lending organizations |
| Financial information is fragmented | A structured financial snapshot and an internal financial-health scoring model |
| Lending criteria may be difficult to interpret | Versioned lending policies and preliminary screening with reason codes |
| Assessment records may be changed or disputed | Versioned cryptographic evidence that can be independently checked against a recorded digest |
| Multiple parties need to coordinate | Separate borrower, lender and administrator interfaces with defined responsibilities |

## Product Showcase

<!-- Add actual screenshots from the same tested version. Do not use concept renders as evidence of implementation. The commented images below become visible after assets exist. -->

| Public Web Marketplace | Borrower iOS Application |
| :---: | :---: |
| <!-- <img src="docs/assets/readme/web-marketplace.webp" alt="FinTrust marketplace" width="480" /> --> *Screenshot: homepage and loan discovery* | <!-- <img src="docs/assets/readme/ios-borrower.webp" alt="FinTrust iOS borrower application" width="480" /> --> *Screenshot: financial assessment and loan application* |
| Discover lending organizations, explore terms and compare published loan products. | Submit an application, review financial assessment information and track application status. |
| **Lender Portal** | **Admin Portal** |
| <!-- <img src="docs/assets/readme/lender-portal.webp" alt="FinTrust lender portal" width="480" /> --> *Screenshot: lending policies and application review* | <!-- <img src="docs/assets/readme/admin-portal.webp" alt="FinTrust admin portal" width="480" /> --> *Screenshot: platform administration and review queue* |
| Publish loan products, define conditions and review applications within an organization's scope. | Manage organization verification, review workflows, notifications and audit records. |

### One ecosystem, distinct responsibilities

| Participant | Role in FinTrust |
| --- | --- |
| Borrower | Discover loan products, provide authorized financial information, submit and track applications |
| Lender | Define loan products and policies, review eligible applications and make lending decisions |
| Platform administrator | Verify organizations, manage platform-level review and oversee operational records |
| Data providers | Supply identity and financial information through authorized integrations; simulated in the MVP |
| Stellar / Soroban | Execute selected screening logic and record verifiable evidence, depending on the configured execution mode |

## End-to-End Workflow

The following diagram describes the intended MVP workflow. Contract and post-approval capabilities depend on the enabled modules and the current tested release.

```mermaid
flowchart TD
    A[Discover and compare loan products] --> B[Borrower submits application]
    B --> C[Identity and financial data collection]
    C --> D[Financial snapshot and FTS assessment]
    D --> E[Policy-driven preliminary screening]
    E --> F{Screening outcome}
    F -->|Additional data required| G[Collect authorized supplementary data]
    G --> D
    F -->|Pass or fail| H[Record assessment and reason codes]
    H --> I[Create versioned evidence digest]
    I --> J[Record and verify proof via configured adapter]
    H --> K[Lender reviews application]
    J -. Evidence for review .-> K
    K --> L{Lender decision}
    L -->|Approved| M[Agreement and simulated disbursement]
    L -->|Rejected| N[Notify borrower]
    M --> O[Loan tracking and repayment lifecycle]
```

1. **Discover:** Borrowers browse lending organizations and compare published products.
2. **Collect:** The application uses identity and financial information from configured providers. The MVP uses simulated provider data.
3. **Assess:** The backend creates a versioned financial snapshot and calculates the internal FTS score.
4. **Screen:** Lending rules evaluate the snapshot against a lender's policy, returning an outcome and reason codes. Supplementary information may trigger reassessment where the lookup-round feature is enabled.
5. **Verify:** An evidence digest can be recorded and read back through the proof adapter. Testnet mode provides an independently inspectable Stellar transaction.
6. **Decide:** The lender makes the final lending decision. An automated screening pass is not a loan approval.
7. **Track:** The product is designed to support the subsequent agreement, disbursement and repayment lifecycle. Verify the current implementation of each post-approval feature before demonstrating it.

## System Architecture

FinTrust uses a hybrid architecture: the backend and database remain responsible for application data, authentication, business orchestration and integrations; smart contracts handle selected deterministic rules or evidence operations.

```mermaid
flowchart TB
    subgraph Clients[Client Applications]
        WEB[Public Web Marketplace]
        IOS[Borrower iOS App]
        ADMIN[Admin Portal]
        LENDER[Lender Portal]
    end
    subgraph OFF[Off-chain Application Layer]
        API[Node.js Backend API]
        SCORE[FTS scoring engine]
        RULES[Lending rules adapter]
        PROOF[Proof worker and adapter]
        DB[(PostgreSQL / Supabase)]
        PROVIDERS[Simulated identity and financial providers]
    end
    subgraph EXEC[Configured Contract Execution]
        LOCAL[Local Soroban execution]
        MOCK[Mock proof adapter]
        RPC[Stellar RPC]
        TESTNET[Stellar Testnet]
        CONTRACT[FinTrustProof contract]
    end
    WEB --> API
    IOS --> API
    ADMIN --> API
    LENDER --> API
    API --> DB
    API --> PROVIDERS
    API --> SCORE
    API --> RULES
    API --> PROOF
    SCORE -. Optional contract adapter .-> LOCAL
    RULES --> LOCAL
    PROOF -. Mock mode .-> MOCK
    PROOF -->|Testnet mode| RPC
    RPC --> TESTNET
    TESTNET --> CONTRACT
    CONTRACT -. Read-back verification .-> PROOF
```

### Off-chain vs. on-chain

| Off-chain | On-chain / contract execution |
| --- | --- |
| Personal identity, financial history and application records | Versioned proof references and cryptographic digests when Testnet proof mode is enabled |
| Application lifecycle, authentication and platform permissions | Selected financial score and lending-rule logic in configured Soroban execution modes |
| Provider integration, reports and lender decisions | Contract-level authorization and deterministic rule evaluation |
| Evidence preparation, transaction submission and reconciliation | Ledger transaction and proof record available for independent verification in Testnet mode |

Raw identity documents and complete financial reports are not intended to be written to the public blockchain. A digest verifies integrity against a reference snapshot; it does not establish that the underlying financial information is true.

## Financial Assessment (FTS)

FinTrust uses an internal financial assessment model, identified in the current technical documentation as `FTS-DEMO-0.2`. The model evaluates structured borrower financial information and produces a score that supports preliminary lending assessment.

- Financial inputs are derived from a defined assessment snapshot.
- The scoring model and the lender's policy are versioned separately.
- Lending screening compares the relevant score and financial indicators, including applicable debt-to-income thresholds, against the selected policy.
- A failed or incomplete assessment can produce reason codes instead of an unexplained binary outcome.

The FTS score is not an official CIC credit score. The UI may use Financial Health Score (FHS) terminology, and the existing Rust contract ABI uses fields such as `fhs_total` and `fhs_floor`; the backend maps its FTS fields to the ABI.

<!-- Add an actual FTS screen or the approved scoring model diagram here. Link the current financial-model specification after confirming its repository path. -->

## Stellar & Soroban

FinTrust uses Stellar and Soroban for selected components of its assessment and proof architecture. It does not move the entire backend or lending operation on-chain.

| Smart contract | Responsibility | Execution described in the MVP documentation |
| --- | --- | --- |
| `FinTrustScore` | Deterministic financial-score calculation from supplied inputs | Backend JavaScript is the default scoring implementation; a local Soroban adapter is available for comparison/configured execution |
| `LendingRules` | Evaluate an application snapshot against versioned lending policies and return reason codes | Local Soroban execution in the Web/iOS demo configuration |
| `FinTrustProof` | Record and retrieve a versioned evidence digest | Mock by default in the startup script unless configured otherwise; actual Stellar Testnet calls in `testnet` mode |

`LendingRules` includes policy registration, borrower data-revision handling and evaluation. The `lookup-rounds` build feature provides additional lookup-round functions. Contract write operations use contract-level authorization; these permissions are distinct from Web/iOS user roles.

### Evidence lifecycle

```mermaid
sequenceDiagram
    participant API as FinTrust Backend
    participant DB as PostgreSQL
    participant RPC as Stellar RPC
    participant SC as FinTrustProof
    API->>DB: Persist versioned assessment snapshot
    API->>API: Compute evidence digest
    API->>RPC: Submit signed record_proof transaction
    RPC->>SC: Invoke authorized contract operation
    SC-->>RPC: Record proof reference and digest
    RPC-->>API: Return transaction result
    API->>RPC: Read get_proof and reconcile digest
    RPC->>SC: Read stored proof
    SC-->>API: Stored digest (via RPC)
    API->>DB: Update proof status and transaction reference
```

This sequence describes **Testnet mode**, not mock execution. A proof is confirmed only after transaction success and the expected digest is read back and matched. Proof status is independent from loan approval status.

## Live Demo & Verification

<!-- Replace these notes with verified, public links before publishing. Never publish secret keys, private demo credentials, or real customer data. -->

| Artifact | What to show | Link / availability |
| --- | --- | --- |
| Public web | Loan discovery and organization marketplace | [fintrust.tvbang.io.vn](https://fintrust.tvbang.io.vn/) |
| Borrower iOS | Financial assessment, application and status tracking | Add verified installation or recorded demo link |
| Admin & lender portals | Review queue, policy evaluation and lender decision | Add recorded demo or authorized demo access instructions |
| Smart-contract visualizer | Policy inputs, screening outcome and reason codes | Add verified demo link |
| Stellar Testnet proof | Transaction hash, contract ID, ledger and matching stored digest | Add actual Testnet Explorer links |
| End-to-end video | One application from borrower submission to lender review and proof verification | Add video URL or repository asset |

<!-- Recommended media block once a real recording has been added:
<p align="center"><a href="YOUR_VERIFIED_VIDEO_URL"><img src="docs/assets/readme/demo-preview.gif" alt="FinTrust end-to-end demo" width="900" /></a></p>
-->

### Try the assessment and integrity demo

1. Use a synthetic borrower profile and submit an application for a published loan product.
2. Open the same application in the appropriate portal and inspect the financial snapshot, score and selected policy.
3. Run the screening workflow and inspect its outcome and reason codes.
4. In Testnet proof mode, open the recorded transaction and read the corresponding proof reference and version.
5. Compare the returned digest with the expected digest. Modify a **local copy** of the assessment snapshot and recompute it to demonstrate an integrity mismatch without altering the original evidence.
6. Show the lender decision separately from the automated screening and blockchain-proof statuses.

## Technology Stack

| Layer | Technology |
| --- | --- |
| Public web & portals | Web frontend (see repository manifests for the exact framework and versions) |
| Mobile | Native iOS application and Xcode toolchain |
| API & business logic | Node.js / JavaScript |
| Database | PostgreSQL / Supabase |
| Smart contracts | Rust / Soroban |
| Blockchain integration | Stellar RPC / Stellar Testnet |
| Deployment | Docker-based deployment where configured |

## Repository Structure

The following is a partial map of known repository paths, not a complete directory listing.

```text
.
├── services/
│   └── api/
│       ├── src/          # API, orchestration, scoring and adapters
│       ├── docs/         # API and backend documentation
│       └── test/         # Backend tests
├── blockchain/
│   ├── lending/          # LendingRules contract
│   └── docs/             # Blockchain documentation
└── scripts/
    └── run-web-ios.sh    # Integrated Web/iOS demo startup
```

<!-- Add the actual web, iOS, FinTrustScore and FinTrustProof directory paths after inspecting the repository. -->

## Quickstart

> **Maintainer note:** The startup script and local demo endpoints below are recorded in the project's technical documentation. The exact clean-install dependency commands, required environment variables, migrations and Xcode project path must be checked against the current repository before this section can be treated as a reproducible fresh-machine setup.

### 1. Prerequisites

- Git and the Node.js version required by the repository.
- PostgreSQL or the project's configured Supabase environment.
- macOS with Xcode for the iOS application and simulator.
- Rust and the Stellar CLI / Soroban toolchain compatible with the contract manifests when building or testing contracts.
- Docker, if required by the selected development or deployment workflow.

### 2. Clone the repository

Clone this repository using GitHub's **Code → HTTPS or SSH** option, then open a terminal in its root directory.

<!-- Insert the actual git clone command after confirming the repository URL. -->

### 3. Configure the environment

Follow the repository's environment templates and database setup documentation. Configure the API, database, authentication and selected provider/contract adapters using local environment variables.

Keep credentials in ignored local configuration or a secret manager. Do not commit private keys, database credentials, API tokens or production user information.

<!-- MAINTAINER TODO: add exact .env paths, install commands, database migration/seed commands and safe demo-account instructions from current source. -->

### 4. Start the integrated demo

Once dependencies and configuration have been prepared according to the repository:

```bash
bash scripts/run-web-ios.sh
```

The technical demo documentation records the following local endpoints:

| Service | Address |
| --- | --- |
| Web | `http://127.0.0.1:5178/` |
| API base | `http://127.0.0.1:4427/api/v2/` |

Use the actual endpoints printed by the startup script if your configuration differs.

For iOS, open the repository's Xcode project or workspace, select its intended scheme and simulator, and configure the API address according to the project documentation. A physical device requires a backend address reachable from that device.

### 5. Configure blockchain execution

FinTrust separates local contract execution from proof recording. Check the startup script and backend adapter configuration before selecting a mode.

| Mode | Purpose |
| --- | --- |
| Local / mock | Development and synthetic-data demonstrations without requiring an external proof transaction |
| Stellar Testnet proof | Submit real Testnet transactions and verify stored evidence using the configured proof contract |

For Testnet mode, use the documented network, contract identifier, authorized signer and RPC configuration. Never use a production signing key for a demo. The exact environment variable names and deployment commands must be taken from the repository, not inferred from this README.

## Testing & Development

The repository contains backend tests and contract-related documentation. Run the test, lint and build commands defined in the current package manifests and contract toolchain.

Key verification areas:

- Financial-score calculation and policy threshold boundaries.
- Application screening outcomes and reason codes.
- Policy versioning and authorization.
- Proof write, read-back verification and digest mismatch detection.
- Borrower, lender and administrator access boundaries.
- End-to-end application status consistency across Web and iOS.

<!-- MAINTAINER TODO: insert exact verified build/test commands and results for the release being documented. -->

## Project Status & Limitations

FinTrust is an MVP / research prototype, not a production-ready credit institution or a real-money lending service.

- Identity verification, banking data and disbursement use simulated integrations in the MVP scope described here.
- The internal financial score and automated screening do not replace the lender's credit decision.
- Stellar Testnet proof transactions are real test-network operations, not evidence of real-money disbursement or Mainnet deployment.
- Local Soroban execution must not be presented as a public Testnet transaction.
- Blockchain integrity verification does not establish the authenticity of off-chain inputs.
- Loan agreement, repayments and portfolio monitoring require release-specific verification; this README does not claim a fully operational commercial loan lifecycle.
- FinTrust does not hold, reserve or allocate a lender's capital.

## Team & Contributions

FinTrust brings together information technology and economics expertise at VKU, combining product development, software engineering, blockchain implementation and financial assessment.

<!-- Add real team members, their agreed roles, and optional public profile links. Do not publish personal details without permission. -->

For contribution instructions, repository ownership, security reporting and support, refer to the project's verified maintainer information.

## License

The license has not been verified for this draft. Refer to the repository's `LICENSE` file if present. Do not infer an open-source license from the reference project's README.

---

<p align="center"><strong>FinTrust — Transparent financial assessment. Verifiable evidence. Responsible lending decisions.</strong></p>
