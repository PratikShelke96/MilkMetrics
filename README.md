# MilkMetrics — Milk Procurement & Dairy Distribution Platform

MilkMetrics is a full-stack milk procurement, quality testing, cold-storage inventory, farmer payment settlement, and commercial dairy distribution management system.

---

## 1. System Architecture

- **Backend**: Express + TypeScript with RESTful API endpoints mounted under `/api/*`.
- **Database**: Relational SQLite database engine (`node:sqlite` in Node.js 22) with foreign keys, prepared statements, indexes, and atomic ACID transaction guarantees.
- **Frontend**: React 19 SPA, Tailwind CSS v4, Lucide icons, responsive typography.
- **Security & Auth**: Password hashing using cryptographically salted `scrypt`, signed session tokens, and strict role-based authorization (Admin, Operator, Farmer).
- **Quality Assurance**: Calibrated physicochemical and organoleptic testing with advisory decision-support ML classification and food safety disclaimers.

---

## 2. Business Workflow & Rules

1. **Farmer Supplier Intake**:
   - Farmers bring milk to the collection center.
   - Operators register or select farmers using unique IDs (`FMR-00001`).
   - Milk quantity, date, time, and shift (morning/evening) are recorded.
2. **Rate Snapshotting**:
   - Baseline procurement rate is **₹80.00 per accepted litre**.
   - Applied rate is snapshotted at collection time. Rate revisions do not alter historical collection amounts.
   - Formula: `Gross Payable = Accepted Quantity × Stored Rate`.
3. **Quality Decision & Silo Inventory**:
   - Milk undergoes physicochemical (pH, Temp, Fat %, SNF) and sensory checks (Taste, Odour, Turbidity, Colour).
   - Advisory ML evaluates sample conformity.
   - **Only accepted milk enters saleable inventory**. Rejected milk is barred and quarantined.
4. **Farmer Settlement Ledger**:
   - Outstanding balance: `Eligible Earnings - Completed Payments`.
   - Supports Cash, UPI, and Bank Transfer with transaction references and printable statements.
5. **Commercial Dairy Distribution**:
   - Dairy companies (e.g., *Sahyadri Agro*, *Panchamrut Foods*) place volume supply orders.
   - Dispatches deduct stock atomically from specific silo batches to prevent negative inventory.
   - Invoices are automatically generated and company receipts reconcile outstanding receivables.

---

## 3. Getting Started

### Prerequisites
- Node.js v22+
- npm

### Installation & Startup
```bash
# Install dependencies
npm install

# Start development server on port 3000
npm run dev

# Run automated test suites
npm test

# Build production bundle
npm run build
```

---

## 4. Default Seed Accounts

The database initializes with the following default credentials for verification:

| Role | Username | Password | Linked Entity |
|---|---|---|---|
| **System Administrator** | `admin` | `Admin@123` | Full administrative access |
| **Shift Operator** | `operator1` | `Operator@123` | Intake, quality testing, and inventory |
| **Farmer (Supplier)** | `farmer1` | `Farmer@123` | Ramesh Tukaram Shinde (`FMR-00001`) |

*Note: The sign-in modal features 1-click quick credentials autofill for instant testing across all three roles.*
# MilkMetrics
