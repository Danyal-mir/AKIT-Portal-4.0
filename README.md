# AKIT Portal & Receipt Generator

Unified offline-ready desktop & web application for **Azad Kashmir School of Information Technology / Azad Kashmir Institute of Information Technology**, supporting **Black**, **White**, and **Color** themes:

1. **Student Management & Fee Portal** — Dashboard, Admissions, Student Directory, 12-Month Fee Ledger (strict to admission date), **Export Excel (`.xlsx`)**, Defaulters & WhatsApp Reminders, Dual-Copy Fee Receipts, Admission Forms, Reports, and JSON Backup.
2. **Diploma & Exam Records** — Track Exams Pending & Diplomas Received, **Import from CSV / `.xlsx`**, **Diploma Picture Upload & Viewer**, Search/Filter, Add/Edit/Delete, and Verification Slip printing.
3. **Auto Receipt Generator** — Sequential payment receipts formatted 3 per A4 portrait page with dashed scissor cutting lines, `localStorage` batch memory, and **Microsoft Word-style Print Preview**.

Courses included:
- 3 Month Certificate Program
- 6 Month Diploma Program
- 1 Year Diploma Program
- Graphic Designing
- Video Editing

## Build Windows `.exe` via GitHub Actions

1. Push this project to a GitHub repository.
2. Open the repository on GitHub and click the **Actions** tab.
3. Select **Build Windows EXE** (it runs automatically on push to `main`/`master`, or click **Run workflow**).
4. Once finished, download the **`AKIT-Portal-Windows-EXE`** artifact containing both the **Setup Installer `.exe`** and the **Portable `.exe`**.

## Local Development

```bash
npm install
npm run dev
npm run build
```
