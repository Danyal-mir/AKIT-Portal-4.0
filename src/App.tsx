import { useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  LayoutDashboard,
  Moon,
  Palette,
  Plus,
  Printer,
  Settings,
  Sun,
  UserPlus,
  Users,
} from 'lucide-react';
import { DiplomaRecordsView } from './components/DiplomaRecordsView';
import {
  ConfirmDialog,
  EditStudentModal,
  PaymentActionModal,
  RecordFeeModal,
  SettingsModal,
  StudentDetailModal,
} from './components/PortalModals';
import { PrintPreviewModal, type PrintPreviewJob } from './components/PrintPreviewModal';
import { ReceiptGeneratorView } from './components/ReceiptGeneratorView';
import {
  AdmissionsView,
  DashboardView,
  DirectoryView,
  FeeLedgerView,
  ReportsView,
  type AdmissionReceiptMode,
} from './components/StudentPortalViews';
import {
  DEFAULT_SETTINGS,
  INITIAL_DIPLOMAS,
  INITIAL_PAYMENTS,
  INITIAL_STUDENTS,
  MONTHS,
  PORTAL_STORAGE_KEYS,
  downloadTextFile,
  getNextReceiptNumber,
  parseYearMonth,
  safeJsonLoad,
  safeJsonSave,
  type DiplomaRecord,
  type FeePayment,
  type InstituteSettings,
  type StudentRecord,
} from './lib/portalData';

type TabId =
  | 'dashboard'
  | 'admissions'
  | 'directory'
  | 'fees'
  | 'reports'
  | 'diplomas'
  | 'receipts';

interface ToastItem {
  id: number;
  message: string;
  tone: 'success' | 'info' | 'danger';
}

interface ConfirmState {
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
}

const NAV_ITEMS: { id: TabId; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'admissions', label: 'Admissions', icon: UserPlus },
  { id: 'directory', label: 'Student Directory', icon: Users },
  { id: 'fees', label: 'Fee Ledger', icon: BookOpen },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'diplomas', label: 'Diploma & Exams', icon: Award },
  { id: 'receipts', label: 'Receipt Generator', icon: Printer },
];

const THEME_STORAGE_KEY = 'akit_theme_v1';
type ThemeMode = 'dark' | 'light' | 'colorful';

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'colorful') return saved;
      return 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'colorful');
    if (theme === 'dark') {
      root.classList.add('dark');
    } else if (theme === 'colorful') {
      root.classList.add('colorful');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const [students, setStudents] = useState<StudentRecord[]>(() =>
    safeJsonLoad<StudentRecord[]>(PORTAL_STORAGE_KEYS.STUDENTS, INITIAL_STUDENTS)
  );
  const [payments, setPayments] = useState<FeePayment[]>(() =>
    safeJsonLoad<FeePayment[]>(PORTAL_STORAGE_KEYS.PAYMENTS, INITIAL_PAYMENTS)
  );
  const [settings, setSettings] = useState<InstituteSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...safeJsonLoad<Partial<InstituteSettings>>(PORTAL_STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS),
  }));
  const [diplomas, setDiplomas] = useState<DiplomaRecord[]>(() =>
    safeJsonLoad<DiplomaRecord[]>(PORTAL_STORAGE_KEYS.DIPLOMAS, INITIAL_DIPLOMAS)
  );

  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const [currentMonth, setCurrentMonth] = useState<string>('October');

  // Modals
  const [recordFeeOpen, setRecordFeeOpen] = useState(false);
  const [feePresetStudentId, setFeePresetStudentId] = useState<string | null>(null);
  const [feePresetMonth, setFeePresetMonth] = useState<string | null>(null);
  const [detailStudent, setDetailStudent] = useState<StudentRecord | null>(null);
  const [editStudent, setEditStudent] = useState<StudentRecord | null>(null);
  const [paymentActionTarget, setPaymentActionTarget] = useState<FeePayment | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

  // Print preview modal state
  const [printPreviewJob, setPrintPreviewJob] = useState<PrintPreviewJob | null>(null);

  // Toast notifications
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = (message: string, tone: 'success' | 'info' | 'danger' = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  };

  useEffect(() => {
    safeJsonSave(PORTAL_STORAGE_KEYS.STUDENTS, students);
  }, [students]);

  useEffect(() => {
    safeJsonSave(PORTAL_STORAGE_KEYS.PAYMENTS, payments);
  }, [payments]);

  useEffect(() => {
    safeJsonSave(PORTAL_STORAGE_KEYS.SETTINGS, settings);
  }, [settings]);

  useEffect(() => {
    safeJsonSave(PORTAL_STORAGE_KEYS.DIPLOMAS, diplomas);
  }, [diplomas]);

  useEffect(() => {
    if (!printPreviewJob) {
      document.documentElement.setAttribute('data-print-job', 'receipts-a4');
    }
  }, [activeTab, printPreviewJob]);

  const handlePrintAdmission = (student: StudentRecord) => {
    setPrintPreviewJob({ kind: 'admission-form', student });
  };

  const handlePrintFeeReceipt = (payment: FeePayment) => {
    const matchedStudent = students.find((s) => s.id === payment.studentId) || null;
    setPrintPreviewJob({ kind: 'fee-receipt-dual', payment, student: matchedStudent });
  };

  const handlePrintDiplomaSlip = (record: DiplomaRecord) => {
    setPrintPreviewJob({ kind: 'diploma-slip', record });
  };

  const handleAddStudent = (student: StudentRecord, receiptMode: AdmissionReceiptMode) => {
    setStudents((prev) => [...prev, student]);
    let createdReceipt: FeePayment | null = null;

    if (receiptMode !== 'none') {
      const { monthIndex, year: admYear } = parseYearMonth(student.admissionDate);
      const admMonth = MONTHS[monthIndex] || currentMonth;
      const receiptYear = admYear > 2000 ? admYear : selectedYear;
      const rcpId = getNextReceiptNumber(payments, receiptYear);
      const includeMonthly = receiptMode === 'admission-and-monthly';
      const totalAmt = includeMonthly
        ? (student.admissionFee || 0) + (student.monthlyFee || 0)
        : student.admissionFee || 0;

      if (totalAmt > 0) {
        createdReceipt = {
          id: rcpId,
          studentId: student.id,
          studentName: student.fullName,
          month: admMonth,
          year: receiptYear,
          feeType: includeMonthly ? 'Admission + Monthly Tuition' : 'Admission Fee',
          amountDue: totalAmt,
          amountPaid: totalAmt,
          remainingBalance: 0,
          status: 'Paid',
          paymentDate: student.admissionDate,
          paymentMethod: 'Cash',
          referenceNo: includeMonthly ? 'ADM-MON-01' : 'ADM-01',
          collectedBy: 'Admin Office',
        };
        setPayments((prev) => [...prev, createdReceipt!]);
      }
    }

    setActiveTab('directory');
    if (createdReceipt) {
      notify(
        `Registered ${student.fullName} (${student.id}) and generated receipt ${createdReceipt.id}.`,
        'success'
      );
      setPrintPreviewJob({
        kind: 'fee-receipt-dual',
        payment: createdReceipt,
        student,
      });
    } else {
      notify(
        `Registered ${student.fullName} (${student.id}). No receipt generated — create one manually anytime.`,
        'success'
      );
    }
  };

  const handleUpdateStudent = (updated: StudentRecord) => {
    setStudents((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    setEditStudent(null);
    notify(`Updated record for ${updated.fullName}.`, 'success');
  };

  const handleDeleteStudent = (student: StudentRecord) => {
    setConfirmState({
      title: 'Delete Student Record',
      message: `Delete "${student.fullName}" (${student.id}) and their entire fee history? This cannot be undone.`,
      confirmLabel: 'Delete',
      onConfirm: () => {
        setStudents((prev) => prev.filter((s) => s.id !== student.id));
        setPayments((prev) => prev.filter((p) => p.studentId !== student.id));
        if (detailStudent?.id === student.id) setDetailStudent(null);
        notify(`Deleted student ${student.fullName}.`, 'danger');
      },
    });
  };

  const handleOpenRecordFee = (studentId?: string, month?: string) => {
    setFeePresetStudentId(studentId || null);
    setFeePresetMonth(month || currentMonth);
    setRecordFeeOpen(true);
  };

  const handleSubmitFeePayment = (draft: Omit<FeePayment, 'id' | 'collectedBy'>) => {
    const newPayment: FeePayment = {
      ...draft,
      id: getNextReceiptNumber(payments, selectedYear),
      collectedBy: 'Admin Office',
    };
    setPayments((prev) => [...prev, newPayment]);
    setRecordFeeOpen(false);
    notify(
      `Recorded ${settings.currency} ${newPayment.amountPaid.toLocaleString()} for ${newPayment.studentName}.`,
      'success'
    );
    handlePrintFeeReceipt(newPayment);
  };

  const handleDeletePayment = (payment: FeePayment) => {
    setConfirmState({
      title: 'Delete Payment Receipt',
      message: `Delete receipt ${payment.id} for ${payment.studentName} (${payment.month} ${payment.year})?\n\nThis will revert the month back to Pending.`,
      confirmLabel: 'Delete',
      onConfirm: () => {
        setPayments((prev) => prev.filter((p) => p.id !== payment.id));
        setPaymentActionTarget(null);
        notify(`Deleted receipt ${payment.id}.`, 'danger');
      },
    });
  };

  const handleExportFullBackup = () => {
    const payload = {
      appName: 'AKIT Unified Institute Portal',
      exportedAt: new Date().toISOString(),
      settings,
      students,
      payments,
      diplomas,
    };
    downloadTextFile(
      `AKIT_Full_Backup_${new Date().toISOString().split('T')[0]}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
    notify('Exported complete portal JSON backup.', 'success');
  };

  const handleImportFullBackup = (file: File) => {
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const parsed = JSON.parse(String(evt.target?.result || ''));
        if (Array.isArray(parsed)) {
          // Support importing standalone diploma backup array directly
          setDiplomas(parsed as DiplomaRecord[]);
          notify(`Restored ${parsed.length} diploma records.`, 'success');
          setSettingsOpen(false);
          return;
        }
        if (Array.isArray(parsed.students)) {
          setStudents(parsed.students as StudentRecord[]);
        }
        if (Array.isArray(parsed.payments)) {
          setPayments(parsed.payments as FeePayment[]);
        }
        if (Array.isArray(parsed.diplomas)) {
          setDiplomas(parsed.diplomas as DiplomaRecord[]);
        }
        if (parsed.settings && typeof parsed.settings === 'object') {
          setSettings({ ...DEFAULT_SETTINGS, ...parsed.settings });
        }
        setSettingsOpen(false);
        notify('Backup restored successfully.', 'success');
      } catch {
        notify('Invalid JSON backup file.', 'danger');
      }
    };
    reader.readAsText(file);
  };

  const handleResetSampleData = () => {
    setConfirmState({
      title: 'Reset All Sample Data',
      message: 'Restore default sample records for students, fee payments, diplomas, and settings?',
      confirmLabel: 'Reset Data',
      onConfirm: () => {
        setStudents(INITIAL_STUDENTS);
        setPayments(INITIAL_PAYMENTS);
        setDiplomas(INITIAL_DIPLOMAS);
        setSettings(DEFAULT_SETTINGS);
        setSettingsOpen(false);
        notify('Reset to default sample data.', 'info');
      },
    });
  };


  return (
    <>
      <div className="app-shell min-h-screen flex flex-col lg:flex-row bg-neutral-100 dark:bg-black text-neutral-900 dark:text-neutral-100 transition-colors">
        {/* Dual-Theme Navigation Sidebar */}
        <aside className="no-print w-full lg:w-[248px] shrink-0 bg-white dark:bg-neutral-950 border-b lg:border-b-0 lg:border-r border-neutral-200 dark:border-neutral-800 flex flex-col lg:sticky lg:top-0 lg:h-screen transition-colors">
          <div className="p-4 lg:p-5 border-b border-neutral-200 dark:border-neutral-800 flex items-center gap-3">
            <img
              src="./assets/aistudio/AKIT_LOGO_04519577.png"
              alt="AKIT Logo"
              className="sidebar-logo-img w-11 h-11 object-contain shrink-0 dark:invert"
            />
            <div className="min-w-0">
              <h1 className="text-base font-bold text-neutral-900 dark:text-white tracking-tight leading-tight">
                AKIT Portal
              </h1>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 truncate">
                {settings.name}
              </p>
            </div>
          </div>

          <nav
            className="flex lg:flex-col gap-1 p-2.5 lg:p-3 overflow-x-auto lg:overflow-y-auto lg:flex-1"
            aria-label="Portal modules"
          >
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => setActiveTab(id)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer text-left ${
                    isActive
                      ? 'bg-neutral-900 text-white dark:bg-white dark:text-black'
                      : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-neutral-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          <div className="hidden lg:flex flex-col gap-2 p-3 border-t border-neutral-200 dark:border-neutral-800">
            {/* Black / White / Colorful Theme Switch */}
            <div
              className="theme-switch-group grid grid-cols-3 gap-1 p-1 rounded-md bg-neutral-100 dark:bg-black border border-neutral-200 dark:border-neutral-800"
              role="group"
              aria-label="App color theme"
            >
              <button
                type="button"
                aria-pressed={theme === 'dark'}
                onClick={() => setTheme('dark')}
                className={`h-8 rounded text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                  theme === 'dark'
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-black'
                    : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                }`}
              >
                <Moon className="w-3 h-3" />
                Black
              </button>
              <button
                type="button"
                aria-pressed={theme === 'light'}
                onClick={() => setTheme('light')}
                className={`h-8 rounded text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                  theme === 'light'
                    ? 'bg-white text-neutral-900 shadow-xs'
                    : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                }`}
              >
                <Sun className="w-3 h-3" />
                White
              </button>
              <button
                type="button"
                aria-pressed={theme === 'colorful'}
                onClick={() => setTheme('colorful')}
                className={`h-8 rounded text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                  theme === 'colorful'
                    ? 'bg-gradient-to-r from-amber-500 via-pink-500 to-violet-600 text-white shadow-xs'
                    : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                }`}
              >
                <Palette className="w-3 h-3" />
                Color
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleOpenRecordFee()}
              className="sidebar-primary-btn h-9 w-full rounded-md bg-neutral-900 dark:bg-white text-white dark:text-black text-xs font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-200 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Record Payment
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="sidebar-secondary-btn h-9 w-full rounded-md border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-black text-neutral-700 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              Settings &amp; Backup
            </button>
          </div>
        </aside>

        {/* Active Module Content */}
        <main className="print-workspace flex-1 min-w-0 flex flex-col bg-neutral-100 dark:bg-black transition-colors">
          {/* Compact mobile quick actions bar */}
          <div className="no-print lg:hidden px-3 py-2.5 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 flex items-center justify-between gap-2">
            <div
              className="theme-switch-group flex items-center gap-0.5 p-0.5 rounded-md bg-neutral-100 dark:bg-black border border-neutral-200 dark:border-neutral-800"
              role="group"
              aria-label="App color theme"
            >
              <button
                type="button"
                aria-pressed={theme === 'dark'}
                onClick={() => setTheme('dark')}
                className={`h-7 px-2 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                  theme === 'dark'
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-black'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                <Moon className="w-3 h-3" />
                Black
              </button>
              <button
                type="button"
                aria-pressed={theme === 'light'}
                onClick={() => setTheme('light')}
                className={`h-7 px-2 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                  theme === 'light'
                    ? 'bg-white text-neutral-900 shadow-xs'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                <Sun className="w-3 h-3" />
                White
              </button>
              <button
                type="button"
                aria-pressed={theme === 'colorful'}
                onClick={() => setTheme('colorful')}
                className={`h-7 px-2 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                  theme === 'colorful'
                    ? 'bg-gradient-to-r from-amber-500 via-pink-500 to-violet-600 text-white shadow-xs'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                <Palette className="w-3 h-3" />
                Color
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="h-8 px-3 rounded-md border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                Settings
              </button>
              <button
                type="button"
                onClick={() => handleOpenRecordFee()}
                className="h-8 px-3 rounded-md bg-neutral-900 dark:bg-white text-white dark:text-black text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Pay
              </button>
            </div>
          </div>

          {activeTab === 'dashboard' && (
            <DashboardView
              students={students}
              payments={payments}
              settings={settings}
              selectedYear={selectedYear}
              currentMonth={currentMonth}
              onGoToFees={() => setActiveTab('fees')}
              onGoToAdmissions={() => setActiveTab('admissions')}
              onPrintReceipt={handlePrintFeeReceipt}
              onDeletePayment={handleDeletePayment}
            />
          )}

          {activeTab === 'admissions' && (
            <AdmissionsView
              students={students}
              settings={settings}
              selectedYear={selectedYear}
              onAddStudent={handleAddStudent}
            />
          )}

          {activeTab === 'directory' && (
            <DirectoryView
              students={students}
              currency={settings.currency}
              onViewStudent={(s) => setDetailStudent(s)}
              onEditStudent={(s) => setEditStudent(s)}
              onGenerateReceipt={(s) => handleOpenRecordFee(s.id, currentMonth)}
              onPrintAdmission={handlePrintAdmission}
              onDeleteStudent={handleDeleteStudent}
              onNotify={notify}
            />
          )}

          {activeTab === 'fees' && (
            <FeeLedgerView
              students={students}
              payments={payments}
              settings={settings}
              selectedYear={selectedYear}
              currentMonth={currentMonth}
              onChangeYear={setSelectedYear}
              onChangeMonth={setCurrentMonth}
              onOpenRecordFee={handleOpenRecordFee}
              onOpenPaymentAction={(p) => setPaymentActionTarget(p)}
              onPrintReceipt={handlePrintFeeReceipt}
              onDeletePayment={handleDeletePayment}
              onNotify={notify}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsView
              payments={payments}
              selectedYear={selectedYear}
              currency={settings.currency}
            />
          )}

          {activeTab === 'diplomas' && (
            <DiplomaRecordsView
              records={diplomas}
              onSaveRecords={setDiplomas}
              onPrintSlip={handlePrintDiplomaSlip}
              onRequestConfirm={(title, message, onConfirm) =>
                setConfirmState({ title, message, confirmLabel: 'Delete', onConfirm })
              }
              onNotify={notify}
            />
          )}

          {activeTab === 'receipts' && (
            <ReceiptGeneratorView
              onPrintReceipts={(batch) =>
                setPrintPreviewJob({ kind: 'receipts-a4', data: batch })
              }
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Dedicated In-App A4 Print Preview Modal (prints all documents reliably) */}
      <PrintPreviewModal
        job={printPreviewJob}
        settings={settings}
        onClose={() => setPrintPreviewJob(null)}
        onNotify={notify}
      />

      {/* Modals */}
      <RecordFeeModal
        open={recordFeeOpen}
        students={students}
        selectedYear={selectedYear}
        currentMonth={currentMonth}
        currency={settings.currency}
        presetStudentId={feePresetStudentId}
        presetMonth={feePresetMonth}
        onClose={() => setRecordFeeOpen(false)}
        onSubmit={handleSubmitFeePayment}
      />

      <StudentDetailModal
        student={detailStudent}
        payments={payments}
        currency={settings.currency}
        onClose={() => setDetailStudent(null)}
        onRecordFee={(sid) => handleOpenRecordFee(sid, currentMonth)}
        onPrintAdmission={handlePrintAdmission}
        onPrintReceipt={handlePrintFeeReceipt}
        onDeletePayment={handleDeletePayment}
      />

      <EditStudentModal
        student={editStudent}
        currency={settings.currency}
        onClose={() => setEditStudent(null)}
        onSave={handleUpdateStudent}
      />

      <PaymentActionModal
        payment={paymentActionTarget}
        currency={settings.currency}
        onClose={() => setPaymentActionTarget(null)}
        onPrint={handlePrintFeeReceipt}
        onDelete={handleDeletePayment}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSaveSettings={(next) => {
          setSettings(next);
          setSettingsOpen(false);
          notify('Institute settings saved.', 'success');
        }}
        onExportFullBackup={handleExportFullBackup}
        onImportFullBackup={handleImportFullBackup}
        onResetSampleData={handleResetSampleData}
      />

      {confirmState && (
        <ConfirmDialog
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          onCancel={() => setConfirmState(null)}
          onConfirm={confirmState.onConfirm}
        />
      )}

      {/* Toast Notifications */}
      <div
        className="no-print fixed bottom-5 right-5 z-[70] flex flex-col gap-2 pointer-events-none"
        role="status"
        aria-live="polite"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-2.5 rounded-lg border text-xs font-medium shadow-xl pointer-events-auto ${
              t.tone === 'success'
                ? 'bg-white dark:bg-neutral-950 border-emerald-500/60 text-emerald-700 dark:text-emerald-300'
                : t.tone === 'danger'
                  ? 'bg-white dark:bg-neutral-950 border-rose-500/60 text-rose-700 dark:text-rose-300'
                  : 'bg-white dark:bg-neutral-950 border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </>
  );
}
