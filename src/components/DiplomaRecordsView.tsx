import { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Download,
  FileSpreadsheet,
  ImagePlus,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  DIPLOMA_COURSES,
  type DiplomaRecord,
  type DiplomaStatus,
} from '../lib/portalData';

interface DiplomaRecordsViewProps {
  records: DiplomaRecord[];
  onSaveRecords: (next: DiplomaRecord[]) => void;
  onPrintSlip: (record: DiplomaRecord) => void;
  onRequestConfirm: (
    title: string,
    message: string,
    onConfirm: () => void
  ) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'danger') => void;
}

interface ParsedImportState {
  fileName: string;
  sheetName: string;
  rows: Omit<DiplomaRecord, 'id' | 'createdAt' | 'updatedAt'>[];
}

function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function formatCellValue(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().split('T')[0];
  }
  return String(val).trim();
}

function compressImageToDataUrl(file: File, maxDim = 1280, quality = 0.8): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = (evt) => {
      const src = String(evt.target?.result || '');
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

function pickField(
  normalizedRow: Map<string, string>,
  aliases: string[]
): string {
  for (const alias of aliases) {
    const exact = normalizedRow.get(alias);
    if (exact) return exact;
  }
  for (const [key, value] of normalizedRow.entries()) {
    if (!value) continue;
    for (const alias of aliases) {
      if (key.includes(alias)) return value;
    }
  }
  return '';
}

function normalizeStatus(raw: string): DiplomaStatus {
  const lower = raw.toLowerCase();
  if (
    lower.includes('receiv') ||
    lower.includes('issu') ||
    lower.includes('complet') ||
    lower.includes('pass') ||
    lower.includes('clear') ||
    lower.includes('done')
  ) {
    return 'Diploma Received';
  }
  return 'Exams Pending';
}

function parseSpreadsheetRows(
  rawRows: Record<string, unknown>[]
): Omit<DiplomaRecord, 'id' | 'createdAt' | 'updatedAt'>[] {
  const year = new Date().getFullYear();
  const parsed: Omit<DiplomaRecord, 'id' | 'createdAt' | 'updatedAt'>[] = [];

  rawRows.forEach((row, idx) => {
    const normalizedRow = new Map<string, string>();
    Object.entries(row).forEach(([key, val]) => {
      normalizedRow.set(normalizeHeader(key), formatCellValue(val));
    });

    const name = pickField(normalizedRow, [
      'studentname',
      'fullname',
      'candidatename',
      'student',
      'name',
    ]);
    const fatherName = pickField(normalizedRow, [
      'fathername',
      'fathersname',
      'father',
      'guardian',
      'parent',
      'sdo',
    ]);
    const rollNumber = pickField(normalizedRow, [
      'rollnumber',
      'rollno',
      'regnumber',
      'regno',
      'registrationnumber',
      'registrationno',
      'registration',
      'roll',
      'reg',
      'id',
      'srno',
    ]);
    const courseName = pickField(normalizedRow, [
      'coursename',
      'course',
      'program',
      'diploma',
      'trade',
      'subject',
      'class',
    ]);
    const statusRaw = pickField(normalizedRow, [
      'diplomastatus',
      'examstatus',
      'status',
      'result',
    ]);
    const contactNumber = pickField(normalizedRow, [
      'contactnumber',
      'contactno',
      'phonenumber',
      'phoneno',
      'whatsapp',
      'contact',
      'mobile',
      'phone',
      'cell',
    ]);
    const dateRaw = pickField(normalizedRow, [
      'examdate',
      'issuedate',
      'completiondate',
      'date',
    ]);
    const remarks = pickField(normalizedRow, [
      'remarks',
      'remark',
      'comments',
      'notes',
      'note',
      'grade',
    ]);

    // Skip rows that have no useful identifying information
    if (!name && !fatherName && !rollNumber && !courseName && !contactNumber) {
      return;
    }

    parsed.push({
      name: name || 'Unnamed Student',
      fatherName: fatherName || '-',
      rollNumber: rollNumber || `AKIT-${year}-IMP-${String(idx + 1).padStart(3, '0')}`,
      courseName: courseName || DIPLOMA_COURSES[0],
      status: normalizeStatus(statusRaw),
      contactNumber,
      date: dateRaw,
      remarks,
    });
  });

  return parsed;
}

export function DiplomaRecordsView({
  records,
  onSaveRecords,
  onPrintSlip,
  onRequestConfirm,
  onNotify,
}: DiplomaRecordsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [courseFilter, setCourseFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | DiplomaStatus>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formState, setFormState] = useState({
    name: '',
    fatherName: '',
    rollNumber: '',
    courseName: DIPLOMA_COURSES[0] as string,
    status: 'Exams Pending' as DiplomaStatus,
    contactNumber: '',
    date: new Date().toISOString().split('T')[0],
    remarks: '',
    diplomaImage: '',
  });

  const [importPreview, setImportPreview] = useState<ParsedImportState | null>(null);
  const [importMode, setImportMode] = useState<'append' | 'replace'>('append');
  const [viewerRecord, setViewerRecord] = useState<DiplomaRecord | null>(null);
  const [quickUploadRecordId, setQuickUploadRecordId] = useState<string | null>(null);

  const importFileRef = useRef<HTMLInputElement | null>(null);
  const formImageRef = useRef<HTMLInputElement | null>(null);
  const quickImageRef = useRef<HTMLInputElement | null>(null);

  const uniqueCourses = Array.from(
    new Set(records.map((r) => r.courseName).filter(Boolean))
  );

  const totalCount = records.length;
  const pendingCount = records.filter((r) => r.status === 'Exams Pending').length;
  const issuedCount = records.filter((r) => r.status === 'Diploma Received').length;

  const filtered = records.filter((r) => {
    if (statusFilter !== 'all' && r.status !== statusFilter) return false;
    if (courseFilter !== 'all' && r.courseName !== courseFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      return (
        (r.name || '').toLowerCase().includes(q) ||
        (r.fatherName || '').toLowerCase().includes(q) ||
        (r.rollNumber || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const openAddModal = () => {
    setEditingId(null);
    setFormState({
      name: '',
      fatherName: '',
      rollNumber: `AKIT-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
      courseName: DIPLOMA_COURSES[0],
      status: 'Exams Pending',
      contactNumber: '',
      date: new Date().toISOString().split('T')[0],
      remarks: '',
      diplomaImage: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (rec: DiplomaRecord) => {
    setEditingId(rec.id);
    setFormState({
      name: rec.name,
      fatherName: rec.fatherName,
      rollNumber: rec.rollNumber,
      courseName: rec.courseName,
      status: rec.status,
      contactNumber: rec.contactNumber || '',
      date: rec.date || '',
      remarks: rec.remarks || '',
      diplomaImage: rec.diplomaImage || '',
    });
    setModalOpen(true);
  };

  const handleFormImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Please select a valid image file (JPG, PNG, etc.).', 'danger');
      return;
    }
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setFormState((prev) => ({ ...prev, diplomaImage: dataUrl }));
      onNotify('Diploma picture attached.', 'success');
    } catch {
      onNotify('Could not load the selected picture.', 'danger');
    }
  };

  const handleQuickImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = quickUploadRecordId;
    e.target.value = '';
    setQuickUploadRecordId(null);
    if (!file || !targetId) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Please select a valid image file (JPG, PNG, etc.).', 'danger');
      return;
    }
    try {
      const dataUrl = await compressImageToDataUrl(file);
      const next = records.map((r) =>
        r.id === targetId ? { ...r, diplomaImage: dataUrl, updatedAt: Date.now() } : r
      );
      onSaveRecords(next);
      if (viewerRecord?.id === targetId) {
        setViewerRecord({ ...viewerRecord, diplomaImage: dataUrl });
      }
      onNotify('Diploma picture saved.', 'success');
    } catch {
      onNotify('Could not save the selected picture.', 'danger');
    }
  };

  const handleRemoveDiplomaImage = (rec: DiplomaRecord) => {
    const next = records.map((r) =>
      r.id === rec.id ? { ...r, diplomaImage: undefined, updatedAt: Date.now() } : r
    );
    onSaveRecords(next);
    setViewerRecord(null);
    onNotify('Diploma picture removed.', 'info');
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    const now = Date.now();
    if (editingId) {
      const next = records.map((r) =>
        r.id === editingId
          ? {
              ...r,
              ...formState,
              name: formState.name.trim(),
              fatherName: formState.fatherName.trim(),
              rollNumber: formState.rollNumber.trim(),
              contactNumber: formState.contactNumber.trim(),
              remarks: formState.remarks.trim(),
              diplomaImage: formState.diplomaImage || undefined,
              updatedAt: now,
            }
          : r
      );
      onSaveRecords(next);
      onNotify(`Updated diploma record for ${formState.name.trim()}.`, 'success');
    } else {
      const nextItem: DiplomaRecord = {
        id: `akit-rec-${now}`,
        name: formState.name.trim(),
        fatherName: formState.fatherName.trim(),
        rollNumber: formState.rollNumber.trim(),
        courseName: formState.courseName,
        status: formState.status,
        contactNumber: formState.contactNumber.trim(),
        date: formState.date,
        remarks: formState.remarks.trim(),
        diplomaImage: formState.diplomaImage || undefined,
        createdAt: now,
        updatedAt: now,
      };
      onSaveRecords([nextItem, ...records]);
      onNotify(`Added diploma record for ${nextItem.name}.`, 'success');
    }
    setModalOpen(false);
  };

  const handleDelete = (rec: DiplomaRecord) => {
    onRequestConfirm(
      'Delete Diploma Record',
      `Are you sure you want to delete the record for "${rec.name}" (${rec.rollNumber})? This cannot be undone.`,
      () => {
        onSaveRecords(records.filter((r) => r.id !== rec.id));
        onNotify(`Deleted record for ${rec.name}.`, 'danger');
      }
    );
  };

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const buffer = evt.target?.result;
        if (!buffer) {
          onNotify('Could not read the selected file.', 'danger');
          return;
        }
        const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
        const firstSheetName = workbook.SheetNames[0];
        if (!firstSheetName) {
          onNotify('No worksheet found inside this file.', 'danger');
          return;
        }
        const worksheet = workbook.Sheets[firstSheetName];
        const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
          defval: '',
          raw: false,
        });
        const parsedRows = parseSpreadsheetRows(rawRows);
        if (parsedRows.length === 0) {
          onNotify('No valid student records found in the file.', 'danger');
          return;
        }
        setImportMode('append');
        setImportPreview({
          fileName: file.name,
          sheetName: firstSheetName,
          rows: parsedRows,
        });
      } catch {
        onNotify('Invalid CSV or Excel (.xlsx) file format.', 'danger');
      }
    };
    reader.onerror = () => {
      onNotify('Failed to read the selected file.', 'danger');
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const handleConfirmImport = () => {
    if (!importPreview) return;
    const now = Date.now();
    const mapped: DiplomaRecord[] = importPreview.rows.map((row, index) => ({
      ...row,
      id: `akit-rec-${now}-${index}`,
      createdAt: now + index,
      updatedAt: now + index,
    }));

    if (importMode === 'replace') {
      onSaveRecords(mapped);
      onNotify(`Imported ${mapped.length} records (replaced existing list).`, 'success');
    } else {
      onSaveRecords([...mapped, ...records]);
      onNotify(`Added ${mapped.length} records from ${importPreview.fileName}.`, 'success');
    }
    setImportPreview(null);
  };

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-[1400px] mx-auto w-full">
      {/* Header row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-neutral-900 dark:text-white tracking-tight">
            Diploma &amp; Exam Records
          </h2>
          <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
            Track upcoming board exams, issued diplomas, and print verification slips
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => importFileRef.current?.click()}
            className="h-9 px-3.5 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-semibold text-neutral-900 dark:text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Import CSV / .xlsx
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="h-9 px-3.5 rounded-md bg-neutral-900 hover:bg-neutral-800 text-xs font-semibold text-white dark:bg-white dark:hover:bg-neutral-200 dark:text-black inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Record
          </button>
          <input
            ref={importFileRef}
            type="file"
            accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            className="hidden"
            onChange={handleImportFileChange}
          />
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg p-4">
          <div className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Total Registered</div>
          <div className="text-2xl font-bold text-neutral-900 dark:text-white mt-1 tabular-nums">{totalCount}</div>
        </div>
        <div className="bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg p-4">
          <div className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Exams Pending</div>
          <div className="text-2xl font-bold text-amber-700 dark:text-amber-400 mt-1 tabular-nums">{pendingCount}</div>
        </div>
        <div className="bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg p-4">
          <div className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Diplomas Received</div>
          <div className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">{issuedCount}</div>
        </div>
        <div className="bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg p-4">
          <div className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Active Courses</div>
          <div className="text-2xl font-bold text-neutral-900 dark:text-white mt-1 tabular-nums">
            {uniqueCourses.length}
          </div>
        </div>
      </div>

      {/* Filters & Status Tabs */}
      <div className="bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-neutral-500 dark:text-neutral-500 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by student name, father name, or roll number..."
              className="h-9 w-full rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black pl-9 pr-3 text-xs text-neutral-900 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:border-neutral-900 dark:focus:border-white focus:outline-none"
            />
          </div>
          <select
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className="h-9 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black px-3 text-xs text-neutral-900 dark:text-white focus:border-neutral-900 dark:focus:border-white focus:outline-none"
          >
            <option value="all">All Courses</option>
            {uniqueCourses.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-neutral-100 dark:bg-black border border-neutral-200 dark:border-neutral-800 rounded-md w-fit">
          {(
            [
              ['all', `All (${totalCount})`],
              ['Exams Pending', `Exams Pending (${pendingCount})`],
              ['Diploma Received', `Diploma Received (${issuedCount})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === key
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-black'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Records Table */}
      <div className="bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-100 dark:bg-black text-neutral-600 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-800 font-semibold">
              <tr>
                <th className="py-3 px-4">Roll / Reg No</th>
                <th className="py-3 px-4">Student &amp; Father Name</th>
                <th className="py-3 px-4">Course</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Contact</th>
                <th className="py-3 px-4">Date &amp; Remarks</th>
                <th className="py-3 px-4 text-center">Diploma Picture</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-neutral-500 dark:text-neutral-500">
                    No diploma records found. Click &ldquo;Import CSV / .xlsx&rdquo; or &ldquo;Add Record&rdquo; to add data.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-neutral-100 dark:hover:bg-neutral-900/60 transition-colors">
                    <td className="py-3 px-4 font-serial font-bold text-neutral-900 dark:text-white whitespace-nowrap">
                      {s.rollNumber}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-neutral-900 dark:text-white">{s.name}</div>
                      <div className="text-[11px] text-neutral-600 dark:text-neutral-400">S/D/O {s.fatherName}</div>
                    </td>
                    <td className="py-3 px-4 text-neutral-700 dark:text-neutral-300">{s.courseName}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          s.status === 'Exams Pending'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {s.status === 'Exams Pending' ? 'Exams Pending' : 'Diploma Received'}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-serial text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                      {s.contactNumber || '-'}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-neutral-800 dark:text-neutral-200 tabular-nums">
                        {s.date || '-'}
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-500 max-w-xs truncate" title={s.remarks}>
                        {s.remarks || ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-center whitespace-nowrap">
                      {s.diplomaImage ? (
                        <button
                          type="button"
                          onClick={() => setViewerRecord(s)}
                          title="View Diploma Picture"
                          className="inline-flex items-center justify-center rounded border border-neutral-300 dark:border-neutral-700 overflow-hidden hover:opacity-90 cursor-pointer bg-white"
                        >
                          <img
                            src={s.diplomaImage}
                            alt={`Diploma of ${s.name}`}
                            className="w-11 h-8 object-cover"
                          />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setQuickUploadRecordId(s.id);
                            quickImageRef.current?.click();
                          }}
                          title="Upload Diploma Picture"
                          className="h-8 px-2.5 rounded-md border border-dashed border-neutral-300 dark:border-neutral-700 text-[11px] font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ImagePlus className="w-3.5 h-3.5" />
                          Upload
                        </button>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onPrintSlip(s)}
                          title="Print Verification Slip"
                          className="p-1.5 rounded text-neutral-700 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200 dark:hover:bg-neutral-800 cursor-pointer"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(s)}
                          title="Edit Record"
                          className="p-1.5 rounded text-neutral-700 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200 dark:hover:bg-neutral-800 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(s)}
                          title="Delete Record"
                          className="p-1.5 rounded text-neutral-600 dark:text-neutral-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-neutral-200 dark:hover:bg-neutral-800 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Diploma Record Modal */}
      {modalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-black/60 dark:bg-black/80 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl w-full max-w-xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
                {editingId ? 'Edit Diploma Record' : 'Add Diploma Record'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveForm} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-neutral-700 dark:text-neutral-300 font-semibold mb-1">
                    Student Full Name *
                  </label>
                  <input
                    required
                    value={formState.name}
                    onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                    className="h-9 w-full rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black px-3 text-neutral-900 dark:text-white focus:border-neutral-900 dark:focus:border-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-neutral-700 dark:text-neutral-300 font-semibold mb-1">
                    Father’s Name *
                  </label>
                  <input
                    required
                    value={formState.fatherName}
                    onChange={(e) => setFormState({ ...formState, fatherName: e.target.value })}
                    className="h-9 w-full rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black px-3 text-neutral-900 dark:text-white focus:border-neutral-900 dark:focus:border-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-neutral-700 dark:text-neutral-300 font-semibold mb-1">
                    Roll / Reg Number *
                  </label>
                  <input
                    required
                    value={formState.rollNumber}
                    onChange={(e) => setFormState({ ...formState, rollNumber: e.target.value })}
                    className="h-9 w-full rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black px-3 text-neutral-900 dark:text-white font-serial focus:border-neutral-900 dark:focus:border-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-neutral-700 dark:text-neutral-300 font-semibold mb-1">
                    Course Name *
                  </label>
                  <select
                    value={formState.courseName}
                    onChange={(e) => setFormState({ ...formState, courseName: e.target.value })}
                    className="h-9 w-full rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black px-3 text-neutral-900 dark:text-white focus:border-neutral-900 dark:focus:border-white focus:outline-none"
                  >
                    {DIPLOMA_COURSES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-neutral-700 dark:text-neutral-300 font-semibold mb-1">
                    Status Category *
                  </label>
                  <select
                    value={formState.status}
                    onChange={(e) =>
                      setFormState({ ...formState, status: e.target.value as DiplomaStatus })
                    }
                    className="h-9 w-full rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black px-3 text-neutral-900 dark:text-white focus:border-neutral-900 dark:focus:border-white focus:outline-none"
                  >
                    <option value="Exams Pending">Exams Pending (Upcoming Papers)</option>
                    <option value="Diploma Received">Diploma Received (Issued)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-neutral-700 dark:text-neutral-300 font-semibold mb-1">
                    Contact Number
                  </label>
                  <input
                    value={formState.contactNumber}
                    onChange={(e) =>
                      setFormState({ ...formState, contactNumber: e.target.value })
                    }
                    placeholder="+92 300 1234567"
                    className="h-9 w-full rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black px-3 text-neutral-900 dark:text-white font-serial focus:border-neutral-900 dark:focus:border-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-neutral-700 dark:text-neutral-300 font-semibold mb-1">
                    Date (Exam / Issue)
                  </label>
                  <input
                    type="date"
                    value={formState.date}
                    onChange={(e) => setFormState({ ...formState, date: e.target.value })}
                    className="h-9 w-full rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black px-3 text-neutral-900 dark:text-white focus:border-neutral-900 dark:focus:border-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-neutral-700 dark:text-neutral-300 font-semibold mb-1">Remarks</label>
                  <input
                    value={formState.remarks}
                    onChange={(e) => setFormState({ ...formState, remarks: e.target.value })}
                    placeholder="Grade A+, Dispatch No..."
                    className="h-9 w-full rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black px-3 text-neutral-900 dark:text-white focus:border-neutral-900 dark:focus:border-white focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-neutral-700 dark:text-neutral-300 font-semibold mb-1">
                    Diploma Picture (Optional)
                  </label>
                  <input
                    ref={formImageRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleFormImageUpload}
                  />
                  {formState.diplomaImage ? (
                    <div className="flex flex-wrap items-center gap-3 p-3 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-black">
                      <img
                        src={formState.diplomaImage}
                        alt="Diploma preview"
                        className="h-20 w-auto max-w-[160px] object-contain rounded border border-neutral-200 dark:border-neutral-700 bg-white"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => formImageRef.current?.click()}
                          className="h-8 px-3 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
                        >
                          <ImagePlus className="w-3.5 h-3.5" />
                          Change Picture
                        </button>
                        <button
                          type="button"
                          onClick={() => setFormState({ ...formState, diplomaImage: '' })}
                          className="h-8 px-3 rounded-md border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-xs font-semibold cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => formImageRef.current?.click()}
                      className="w-full h-16 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-black hover:bg-neutral-100 dark:hover:bg-neutral-900 flex items-center justify-center gap-2 text-xs font-semibold text-neutral-700 dark:text-neutral-300 cursor-pointer transition-colors"
                    >
                      <ImagePlus className="w-4 h-4" />
                      Click to Upload Diploma Picture (JPG / PNG)
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-200 dark:border-neutral-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-9 px-4 rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 rounded-md bg-neutral-900 text-white dark:bg-white dark:text-black font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-200 cursor-pointer"
                >
                  {editingId ? 'Update Record' : 'Save Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CSV / .xlsx Import Preview Modal */}
      {importPreview && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/60 dark:bg-black/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Import CSV or Excel Preview"
        >
          <div className="bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
                  Import Preview ({importPreview.rows.length} records found)
                </h3>
                <p className="text-[11px] text-neutral-600 dark:text-neutral-400 truncate mt-0.5">
                  File: {importPreview.fileName} · Sheet: {importPreview.sheetName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportPreview(null)}
                className="text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white cursor-pointer"
                aria-label="Close import preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 flex-1 overflow-y-auto space-y-4 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 font-semibold text-neutral-800 dark:text-neutral-200 cursor-pointer">
                  <input
                    type="radio"
                    name="importMode"
                    value="append"
                    checked={importMode === 'append'}
                    onChange={() => setImportMode('append')}
                  />
                  Add to existing records ({records.length})
                </label>
                <label className="inline-flex items-center gap-2 font-semibold text-neutral-800 dark:text-neutral-200 cursor-pointer">
                  <input
                    type="radio"
                    name="importMode"
                    value="replace"
                    checked={importMode === 'replace'}
                    onChange={() => setImportMode('replace')}
                  />
                  Replace all existing records
                </label>
              </div>

              <div className="border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden">
                <div className="overflow-x-auto max-h-[340px]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-neutral-100 dark:bg-black text-neutral-600 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-800 font-semibold sticky top-0">
                      <tr>
                        <th className="py-2 px-3">#</th>
                        <th className="py-2 px-3">Roll / Reg No</th>
                        <th className="py-2 px-3">Student Name</th>
                        <th className="py-2 px-3">Father Name</th>
                        <th className="py-2 px-3">Course</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-3">Contact</th>
                        <th className="py-2 px-3">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                      {importPreview.rows.slice(0, 50).map((row, idx) => (
                        <tr key={`${row.rollNumber}-${idx}`}>
                          <td className="py-2 px-3 text-neutral-500 tabular-nums">{idx + 1}</td>
                          <td className="py-2 px-3 font-serial font-semibold text-neutral-900 dark:text-white whitespace-nowrap">
                            {row.rollNumber}
                          </td>
                          <td className="py-2 px-3 font-medium text-neutral-900 dark:text-white">
                            {row.name}
                          </td>
                          <td className="py-2 px-3 text-neutral-700 dark:text-neutral-300">
                            {row.fatherName}
                          </td>
                          <td className="py-2 px-3 text-neutral-700 dark:text-neutral-300">
                            {row.courseName}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            <span
                              className={`font-semibold ${
                                row.status === 'Exams Pending'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {row.status}
                            </span>
                          </td>
                          <td className="py-2 px-3 font-serial text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                            {row.contactNumber || '-'}
                          </td>
                          <td className="py-2 px-3 text-neutral-700 dark:text-neutral-300 tabular-nums whitespace-nowrap">
                            {row.date || '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              {importPreview.rows.length > 50 && (
                <p className="text-[11px] text-neutral-500">
                  Showing first 50 of {importPreview.rows.length} rows. All {importPreview.rows.length} records will be imported.
                </p>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportPreview(null)}
                className="h-9 px-4 rounded-md border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                className="h-9 px-4 rounded-md bg-neutral-900 text-white dark:bg-white dark:text-black text-xs font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-200 cursor-pointer"
              >
                Import {importPreview.rows.length} Records
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden quick photo uploader for table rows */}
      <input
        ref={quickImageRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleQuickImageUpload}
      />

      {/* Full-size Diploma Picture Viewer Modal */}
      {viewerRecord && viewerRecord.diplomaImage && (
        <div
          className="no-print fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Diploma Picture Viewer"
        >
          <div className="bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-neutral-900 dark:text-white truncate">
                  Diploma Picture — {viewerRecord.name}
                </h3>
                <p className="text-[11px] text-neutral-600 dark:text-neutral-400 font-serial">
                  {viewerRecord.rollNumber} · {viewerRecord.courseName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewerRecord(null)}
                className="text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white cursor-pointer"
                aria-label="Close viewer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-auto p-4 bg-neutral-200 dark:bg-neutral-900 flex items-center justify-center">
              <img
                src={viewerRecord.diplomaImage}
                alt={`Diploma of ${viewerRecord.name}`}
                className="max-h-[65vh] w-auto max-w-full object-contain rounded shadow-lg bg-white"
              />
            </div>

            <div className="px-5 py-3 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => handleRemoveDiplomaImage(viewerRecord)}
                className="h-9 px-3 rounded-md border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove Picture
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setQuickUploadRecordId(viewerRecord.id);
                    quickImageRef.current?.click();
                  }}
                  className="h-9 px-3 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  Change Picture
                </button>
                <a
                  href={viewerRecord.diplomaImage}
                  download={`Diploma_${viewerRecord.rollNumber || viewerRecord.name}.jpg`}
                  className="h-9 px-3.5 rounded-md bg-neutral-900 text-white dark:bg-white dark:text-black text-xs font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-200 inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
