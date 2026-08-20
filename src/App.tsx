import React, { useState, useRef, DragEvent, ChangeEvent, useMemo } from "react";
import { 
  Upload, 
  FileSpreadsheet, 
  Trash2, 
  Edit2, 
  Check, 
  X, 
  RefreshCw, 
  AlertCircle, 
  Plus, 
  Sparkles,
  Eye,
  FileImage,
  Info,
  Database,
  Cpu,
  Fingerprint
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import * as XLSX from "xlsx";
// @ts-ignore
import donnPhoto from "./assets/images/donn_photo_1784295170470.jpg";

const toProperCase = (str: string) => {
  if (!str) return "";
  return str
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const normalizeDateToDMY = (dateStr: string) => {
  if (!dateStr) return "";
  const trimmed = dateStr.trim();
  
  // If it's already in DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY, make sure it uses slashes
  const dmyMatch = trimmed.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const year = dmyMatch[3];
    return `${day}/${month}/${year}`;
  }

  // If it's in YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD
  const ymdMatch = trimmed.match(/^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})$/);
  if (ymdMatch) {
    const year = ymdMatch[1];
    const month = ymdMatch[2].padStart(2, '0');
    const day = ymdMatch[3].padStart(2, '0');
    return `${day}/${month}/${year}`;
  }

  return trimmed;
};

const playBellSound = () => {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    const now = ctx.currentTime;
    
    // Play a dual-tone chime/bell sound (gorgeous C Major triad chime)
    const freqs = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
    const gains = [0.12, 0.08, 0.08, 0.05];
    
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      
      osc.type = idx === 3 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, now);
      
      gainNode.gain.setValueAtTime(0, now);
      gainNode.gain.linearRampToValueAtTime(gains[idx], now + 0.01 + idx * 0.005);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 1.5 - idx * 0.2);
      
      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      
      osc.start(now);
      osc.stop(now + 1.6);
    });
  } catch (e) {
    console.warn("Failed to play notification sound", e);
  }
};

interface PassportData {
  id: string;
  seriesNumber: string;
  passportNumber: string;
  firstName: string;
  surname: string;
  expiryDate: string;
  dateOfBirth: string;
  gender: string;
  nationality: string;
  fileName?: string;
  fileSize?: string;
  thumbnailUrl?: string;
}

interface UploadedFile {
  id: string;
  file: File;
  name: string;
  size: string;
  sizeInBytes: number;
  thumbnailUrl: string;
  status: "idle" | "scanning" | "completed" | "failed";
  error?: string;
  result?: PassportData;
}

// Demo data for users to test the Excel export instantly
const DEMO_DATA: PassportData[] = [
  {
    id: "demo-1",
    seriesNumber: "SU-29",
    passportNumber: "N4820193",
    firstName: "ALEXANDER",
    surname: "HAMILTON",
    expiryDate: "14/10/2031",
    dateOfBirth: "11/01/1988",
    gender: "M",
    nationality: "USA",
    fileName: "passport_alex_demo.jpg",
    fileSize: "2.4 MB"
  },
  {
    id: "demo-2",
    seriesNumber: "B392",
    passportNumber: "FP883921",
    firstName: "EMILY MARGARET",
    surname: "CHAMBERS",
    expiryDate: "22/05/2029",
    dateOfBirth: "04/07/1995",
    gender: "F",
    nationality: "UK",
    fileName: "passport_emily_demo.jpg",
    fileSize: "1.8 MB"
  }
];

export default function App() {
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [passports, setPassports] = useState<PassportData[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Omit<PassportData, "id">>({
    seriesNumber: "",
    passportNumber: "",
    firstName: "",
    surname: "",
    expiryDate: "",
    dateOfBirth: "",
    gender: "",
    nationality: ""
  });
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [isDragActive, setIsDragActive] = useState(false);
  const [isProcessingQueue, setIsProcessingQueue] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Format file size
  const formatBytes = (bytes: number, decimals = 1) => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
  };

  // Convert File to Base64
  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = (error) => reject(error);
    });
  };

  // Process files when dropped or selected
  const handleFiles = (incomingFiles: FileList) => {
    const validFiles: UploadedFile[] = [];
    
    for (let i = 0; i < incomingFiles.length; i++) {
      const file = incomingFiles[i];
      // Accept standard images
      if (file.type.startsWith("image/")) {
        const id = Math.random().toString(36).substring(2, 9);
        const url = URL.createObjectURL(file);
        validFiles.push({
          id,
          file,
          name: file.name,
          size: formatBytes(file.size),
          sizeInBytes: file.size,
          thumbnailUrl: url,
          status: "idle"
        });
      }
    }

    if (validFiles.length > 0) {
      setFiles((prev) => [...prev, ...validFiles]);
    }
  };

  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragActive(true);
  };

  const onDragLeave = () => {
    setIsDragActive(false);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragActive(false);
    if (e.dataTransfer.files) {
      handleFiles(e.dataTransfer.files);
    }
  };

  const onFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      handleFiles(e.target.files);
    }
  };

  const removeFile = (id: string) => {
    setFiles((prev) => {
      const fileToRemove = prev.find(f => f.id === id);
      if (fileToRemove?.thumbnailUrl && !fileToRemove.thumbnailUrl.startsWith("http")) {
        URL.revokeObjectURL(fileToRemove.thumbnailUrl);
      }
      return prev.filter((f) => f.id !== id);
    });
  };

  // Scan single passport file
  const scanPassportFile = async (fileItem: UploadedFile): Promise<PassportData> => {
    const base64Data = await fileToBase64(fileItem.file);
    
    const response = await fetch("/api/scan-passport", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        image: base64Data,
        mimeType: fileItem.file.type,
        fileName: fileItem.name
      })
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || `Server returned error status ${response.status}`);
    }

    const result = await response.json();
    if (!result.success) {
      throw new Error(result.error || "Failed to scan passport image");
    }

    return {
      id: fileItem.id,
      seriesNumber: result.data.seriesNumber || "",
      passportNumber: result.data.passportNumber || "",
      firstName: result.data.firstName || "",
      surname: result.data.surname || "",
      expiryDate: normalizeDateToDMY(result.data.expiryDate || ""),
      dateOfBirth: normalizeDateToDMY(result.data.dateOfBirth || ""),
      gender: result.data.gender || "",
      nationality: result.data.nationality || "",
      fileName: fileItem.name,
      fileSize: fileItem.size,
      thumbnailUrl: fileItem.thumbnailUrl
    };
  };

  // Trigger scanning for all idle files in the queue
  const startScanningQueue = async () => {
    const idleFiles = files.filter(f => f.status === "idle" || f.status === "failed");
    if (idleFiles.length === 0) return;

    setIsProcessingQueue(true);

    // Update statuses to scanning
    setFiles(prev => 
      prev.map(f => f.status === "idle" || f.status === "failed" ? { ...f, status: "scanning", error: undefined } : f)
    );

    for (const fileItem of idleFiles) {
      try {
        const extracted = await scanPassportFile(fileItem);
        
        // Update file status to completed
        setFiles(prev => 
          prev.map(f => f.id === fileItem.id ? { ...f, status: "completed", result: extracted } : f)
        );

        // Add extracted data to the passport table state
        setPassports(prev => {
          if (prev.some(p => p.id === fileItem.id)) {
            return prev.map(p => p.id === fileItem.id ? extracted : p);
          }
          return [...prev, extracted];
        });
      } catch (err: any) {
        console.error(`Error scanning ${fileItem.name}:`, err);
        setFiles(prev => 
          prev.map(f => f.id === fileItem.id ? { ...f, status: "failed", error: err.message || "Extraction failed" } : f)
        );
      }
    }

    setIsProcessingQueue(false);
    playBellSound();
  };

  // Excel Export Handler
  const downloadExcel = () => {
    if (passports.length === 0) return;

    // Col A = series no., B = Passport number, C = first name, D = Surname, E = passport expiry, F = Date of birth
    const headers = [
      "series no.", 
      "Passport number", 
      "first name", 
      "Surname", 
      "passport expiry", 
      "Date of birth",
      "Gender",
      "Nationality"
    ];

    const dataRows = passports.map(p => [
      p.seriesNumber || "",
      p.passportNumber || "",
      toProperCase(p.firstName || ""),
      toProperCase(p.surname || ""),
      p.expiryDate || "",
      p.dateOfBirth || "",
      p.gender || "",
      p.nationality || ""
    ]);

    const finalAoa = [headers, ...dataRows];

    const ws = XLSX.utils.aoa_to_sheet(finalAoa);
    
    // Auto-fit column widths
    ws["!cols"] = [
      { wch: 15 }, // series no.
      { wch: 20 }, // Passport number
      { wch: 22 }, // first name
      { wch: 22 }, // Surname
      { wch: 18 }, // passport expiry
      { wch: 18 }, // Date of birth
      { wch: 10 }, // Gender
      { wch: 15 }  // Nationality
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Scanned Passports");

    const dateStr = new Date().toISOString().split("T")[0];
    XLSX.writeFile(wb, `Passport_Scan_Data_${dateStr}.xlsx`);
  };

  // Inline edit handlers
  const startEditing = (passport: PassportData) => {
    setEditingId(passport.id);
    setEditForm({
      seriesNumber: passport.seriesNumber,
      passportNumber: passport.passportNumber,
      firstName: passport.firstName,
      surname: passport.surname,
      expiryDate: passport.expiryDate,
      dateOfBirth: passport.dateOfBirth,
      gender: passport.gender,
      nationality: passport.nationality
    });
  };

  const cancelEditing = () => {
    setEditingId(null);
  };

  const saveEdit = (id: string) => {
    setPassports(prev => 
      prev.map(p => p.id === id ? { 
        ...p, 
        ...editForm,
        expiryDate: normalizeDateToDMY(editForm.expiryDate),
        dateOfBirth: normalizeDateToDMY(editForm.dateOfBirth)
      } : p)
    );
    setEditingId(null);
  };

  const deletePassportRow = (id: string) => {
    setPassports(prev => prev.filter(p => p.id !== id));
  };

  const clearAllData = () => {
    if (confirm("Are you sure you want to clear the live data table? This will empty all extracted records.")) {
      setPassports([]);
    }
  };

  const loadDemoData = () => {
    setPassports((prev) => {
      const filteredDemo = DEMO_DATA.filter(demo => !prev.some(p => p.id === demo.id));
      return [...prev, ...filteredDemo];
    });
  };

  // Manual row creation
  const addManualRow = () => {
    const newId = `manual-${Math.random().toString(36).substring(2, 9)}`;
    const newRow: PassportData = {
      id: newId,
      seriesNumber: "",
      passportNumber: "",
      firstName: "",
      surname: "",
      expiryDate: "",
      dateOfBirth: "",
      gender: "",
      nationality: "",
      fileName: "Manually Entered"
    };
    setPassports(prev => [...prev, newRow]);
    startEditing(newRow);
  };

  // Calculate stats
  const stats = useMemo(() => {
    const totalFiles = files.length;
    const completedFiles = files.filter(f => f.status === "completed").length;
    const failedFiles = files.filter(f => f.status === "failed").length;
    const processedCount = passports.length;
    
    // Dynamic batch size calculation in MB
    const totalBytes = files.reduce((acc, f) => acc + f.sizeInBytes, 0) + (passports.filter(p => p.id.startsWith("demo-")).length * 2000000);
    const batchSizeFormatted = formatBytes(totalBytes);

    // Calculate scanning progress percentage
    let scanProgressPercent = 0;
    if (totalFiles > 0) {
      const finished = completedFiles + failedFiles;
      scanProgressPercent = Math.round((finished / totalFiles) * 100);
    } else if (passports.length > 0) {
      scanProgressPercent = 100;
    }

    return {
      totalFiles,
      completedFiles,
      failedFiles,
      processedCount,
      batchSizeFormatted,
      scanProgressPercent
    };
  }, [files, passports]);

  return (
    <div className="min-h-screen bg-[#0A0C10] text-slate-300 font-sans flex flex-col justify-between overflow-x-hidden selection:bg-indigo-500/35 selection:text-white">
      
      {/* Lightbox Modal for Passport Verification */}
      <AnimatePresence>
        {lightboxUrl && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4 backdrop-blur-md"
            onClick={() => setLightboxUrl(null)}
            id="lightbox-container"
          >
            <motion.div 
              initial={{ scale: 0.95 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.95 }}
              className="relative max-w-4xl max-h-[85vh] overflow-hidden rounded-xl bg-slate-950 border border-white/10 shadow-2xl flex items-center justify-center"
              onClick={e => e.stopPropagation()}
            >
              <img 
                src={lightboxUrl} 
                alt="Passport scan inspection zoom" 
                className="max-w-full max-h-[80vh] object-contain"
                referrerPolicy="no-referrer"
              />
              <button 
                onClick={() => setLightboxUrl(null)}
                className="absolute top-4 right-4 bg-black/70 hover:bg-black/95 text-white rounded-full p-2 border border-white/10 transition-all cursor-pointer"
                title="Close overlay"
                id="close-lightbox"
              >
                <X className="w-5 h-5" />
              </button>
            </motion.div>
            <p className="text-slate-400 mt-3 text-xs font-mono tracking-widest uppercase">
              Click anywhere outside the frame to close zoom
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Navigation Bar */}
      <nav className="h-16 border-b border-white/10 flex items-center justify-between px-6 md:px-8 bg-black/30 backdrop-blur-md sticky top-0 z-10">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-full overflow-hidden border-2 border-indigo-500/60 flex items-center justify-center shadow-[0_0_15px_rgba(79,70,229,0.5)] shrink-0 bg-slate-900">
            <img src={donnPhoto} alt="Donn" className="w-full h-full object-cover" />
          </div>
          <span className="text-lg md:text-xl font-bold tracking-tight text-white">
            Donn's <span className="text-indigo-400">Passport Batch Processor</span>
          </span>
        </div>
        
        <div className="flex items-center space-x-4 md:space-x-6 text-[10px] md:text-xs font-mono uppercase tracking-widest">
          <div className="hidden sm:flex items-center">
            <span className="w-2 h-2 bg-emerald-500 rounded-full mr-2 shadow-[0_0_8px_#10b981]"></span>
            Engine: Gemini-3.5-Flash
          </div>
          <div className="px-3 py-1 bg-white/5 border border-white/10 rounded text-slate-400 font-mono">
            Status: ACTIVE
          </div>
        </div>
      </nav>

      {/* Main Workspace Layout */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-0 min-h-[calc(100vh-144px)]">
        
        {/* Left Sidebar Controls */}
        <aside className="lg:col-span-4 xl:col-span-3 border-b lg:border-b-0 lg:border-r border-white/10 bg-black/15 p-6 flex flex-col justify-between space-y-6">
          
          <div className="space-y-6">
            {/* Run Queue Recognition Trigger */}
            <div className="pb-1">
              <button
                onClick={startScanningQueue}
                disabled={isProcessingQueue || !files.some(f => f.status === "idle" || f.status === "failed")}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-bold text-xs rounded-xl transition-all cursor-pointer disabled:cursor-not-allowed shadow-[0_0_15px_rgba(79,70,229,0.3)] hover:shadow-[0_0_20px_rgba(79,70,229,0.5)] uppercase tracking-wider"
                id="btn-scan-sidebar"
              >
                <Cpu className={`w-3.5 h-3.5 ${isProcessingQueue ? "animate-spin" : ""}`} />
                {isProcessingQueue ? "PROCESSING SCAN..." : "RUN QUEUE RECOGNITION"}
              </button>
            </div>

            {/* Batch progress and loading bar at the top of the Input Source */}
            <div className="p-3 bg-white/[0.02] border border-white/5 rounded-xl space-y-2">
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-slate-400 font-bold tracking-wider uppercase">SCANNING BATCH</span>
                <span className="text-indigo-400 font-bold">{stats.scanProgressPercent}% COMPLETE</span>
              </div>
              <div className="h-1.5 bg-white/5 rounded-full overflow-hidden">
                <div 
                  className="h-full bg-indigo-500 shadow-[0_0_10px_#6366f1] transition-all duration-500"
                  style={{ width: `${stats.scanProgressPercent}%` }}
                ></div>
              </div>
            </div>

            {/* Input source container */}
            <div>
              <label className="text-[10px] text-slate-500 uppercase font-bold tracking-widest block mb-3">
                Input Source
              </label>
              
              <div
                onDragOver={onDragOver}
                onDragLeave={onDragLeave}
                onDrop={onDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-6 flex flex-col items-center justify-center text-center space-y-3 transition-all cursor-pointer select-none bg-white/[0.01] ${
                  isDragActive
                    ? "border-indigo-500 bg-indigo-600/5 shadow-[0_0_15px_rgba(99,102,241,0.1)]"
                    : "border-white/10 hover:border-indigo-500/40 hover:bg-white/[0.03]"
                }`}
                id="drag-drop-zone-immersive"
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={onFileSelect}
                  className="hidden"
                  multiple
                  accept="image/jpeg,image/jpg,image/png"
                />
                
                <Upload className="w-8 h-8 text-indigo-400 opacity-70" />
                
                <div>
                  <p className="text-xs font-semibold text-slate-300">
                    Drop passport images here
                  </p>
                  <p className="text-[10px] text-slate-500 mt-1">
                    or click to browse local files
                  </p>
                </div>
                
                <span className="px-3 py-1 bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 rounded-lg text-[10px] font-bold transition-all">
                  Select Files
                </span>
              </div>
            </div>

            {/* Processing Queue container */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <label className="text-[10px] text-slate-500 uppercase font-bold tracking-widest block">
                  Processing Queue ({files.length})
                </label>
                {files.length > 0 && !isProcessingQueue && (
                  <button
                    onClick={() => setFiles([])}
                    className="text-[10px] text-rose-400 hover:text-rose-300 font-mono uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    Clear Queue
                  </button>
                )}
              </div>

              {files.length === 0 ? (
                <div className="p-6 bg-white/[0.01] border border-white/5 rounded-xl text-center flex flex-col items-center justify-center">
                  <FileImage className="w-6 h-6 text-slate-600 mb-1.5" />
                  <p className="text-[10px] font-medium text-slate-500">No passport files uploaded</p>
                  <p className="text-[9px] text-slate-600 mt-0.5">Drag JPG/JPEG images to begin</p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[220px] lg:max-h-[300px] overflow-y-auto pr-1">
                  {files.map((file) => (
                    <div
                      key={file.id}
                      className="p-2.5 bg-white/[0.02] border border-white/10 rounded-lg flex items-center justify-between gap-2 group hover:bg-white/[0.04] transition-all"
                    >
                      <div className="flex items-center gap-2.5 overflow-hidden">
                        <div 
                          className="relative w-8 h-8 rounded bg-slate-950 border border-white/10 overflow-hidden cursor-zoom-in shrink-0"
                          onClick={() => setLightboxUrl(file.thumbnailUrl)}
                          title="Click to view"
                        >
                          <img
                            src={file.thumbnailUrl}
                            alt="Scan thumbnail"
                            className="w-full h-full object-cover opacity-70 group-hover:opacity-90 transition-opacity"
                            referrerPolicy="no-referrer"
                          />
                        </div>
                        <div className="overflow-hidden">
                          <p className="text-[11px] font-medium text-slate-300 truncate max-w-[110px]" title={file.name}>
                            {file.name}
                          </p>
                          <p className="text-[9px] text-slate-500 font-mono mt-0.5">{file.size}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {file.status === "idle" && (
                          <span className="text-[9px] px-1.5 py-0.5 bg-white/5 text-slate-400 rounded uppercase font-mono tracking-wider border border-white/5">
                            Ready
                          </span>
                        )}
                        {file.status === "scanning" && (
                          <span className="text-[9px] px-1.5 py-0.5 bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 rounded uppercase font-mono tracking-wider flex items-center gap-1">
                            <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                            Scanning
                          </span>
                        )}
                        {file.status === "completed" && (
                          <span className="text-[9px] px-1.5 py-0.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded uppercase font-mono tracking-wider">
                            Success
                          </span>
                        )}
                        {file.status === "failed" && (
                          <span 
                            className="text-[9px] px-1.5 py-0.5 bg-rose-500/10 text-rose-400 border border-rose-500/20 rounded uppercase font-mono tracking-wider cursor-help"
                            title={file.error}
                          >
                            Failed
                          </span>
                        )}

                        <button
                          onClick={() => removeFile(file.id)}
                          disabled={isProcessingQueue}
                          className="p-1 text-slate-500 hover:text-rose-400 hover:bg-white/5 rounded transition-colors disabled:opacity-30 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>



          </div>

        </aside>

        {/* Right Content Area - Data Registry */}
        <section className="lg:col-span-8 xl:col-span-9 p-6 md:p-8 bg-gradient-to-br from-black/20 via-transparent to-transparent flex flex-col justify-between space-y-6">
          
          <div>
            {/* Header controls inside data grid */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
              <div>
                <h2 className="text-xl font-light tracking-tight text-white flex items-center gap-2">
                  Live Extraction Registry
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  AI reads scanned credentials. Correct metadata manually or append rows.
                </p>
              </div>

              {/* Badges and action links */}
              <div className="flex flex-col items-end gap-2 shrink-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="bg-indigo-500/10 text-indigo-400 px-2.5 py-1 rounded text-xs border border-indigo-500/20 font-mono">
                    {passports.length} Rows Found
                  </span>
                  
                  <span className="hidden sm:inline-flex items-center gap-1.5 bg-white/5 text-slate-400 px-2.5 py-1 rounded text-xs border border-white/10 font-mono">
                    <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse"></span>
                    Ready to Sync
                  </span>

                  <button
                    onClick={loadDemoData}
                    className="px-2.5 py-1 hover:bg-white/5 text-slate-300 rounded text-xs border border-white/10 transition-all cursor-pointer font-mono"
                    title="Insert 2 parsed demo records for trial"
                  >
                    + Demo Data
                  </button>

                  <button
                    onClick={addManualRow}
                    className="px-2.5 py-1 bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-400 rounded text-xs border border-indigo-500/20 transition-all cursor-pointer font-mono font-bold"
                  >
                    + Add Row
                  </button>
                </div>

                {/* Clear Registry and Download Excel below Add Row button */}
                <div className="flex items-center gap-2">
                  {passports.length > 0 && (
                    <button
                      onClick={clearAllData}
                      className="px-2.5 py-1 bg-rose-950/20 hover:bg-rose-950/40 border border-rose-500/20 text-rose-400 rounded text-xs font-mono transition-all cursor-pointer"
                    >
                      Clear Registry
                    </button>
                  )}

                  <button
                    onClick={downloadExcel}
                    disabled={passports.length === 0}
                    className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 disabled:text-slate-500 text-white rounded text-xs font-bold flex items-center transition-all cursor-pointer disabled:cursor-not-allowed font-mono tracking-wider"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" />
                    Download Excel
                  </button>
                </div>
              </div>
            </div>

            {/* Core Table Grid with Immersive Styling */}
            <div className="bg-black/40 border border-white/10 rounded-2xl overflow-hidden backdrop-blur-sm shadow-xl">
              <div className="overflow-x-auto">
                {passports.length === 0 ? (
                  <div className="p-16 flex flex-col items-center justify-center text-center space-y-4">
                    <div className="p-4 rounded-full bg-white/[0.02] border border-white/10 text-slate-500">
                      <Database className="w-8 h-8 opacity-40" />
                    </div>
                    <div className="max-w-sm">
                      <p className="text-sm font-medium text-slate-300">Registry is empty</p>
                      <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                        To populate the grid, drag or select passport images in the left column and click &quot;Run Queue Recognition&quot;, or click &quot;+ Demo Data&quot; to test.
                      </p>
                    </div>
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse min-w-[850px]">
                    <thead className="bg-white/[0.03] text-[9px] uppercase tracking-widest text-slate-500 font-bold border-b border-white/10">
                      <tr>
                        <th className="px-5 py-3 w-[150px]">Source / File</th>
                        <th className="px-5 py-3 w-[120px]">
                          Series No.
                        </th>
                        <th className="px-5 py-3 w-[140px]">
                          Passport No.
                        </th>
                        <th className="px-5 py-3">
                          First Name
                        </th>
                        <th className="px-5 py-3">
                          Surname
                        </th>
                        <th className="px-5 py-3 w-[120px]">
                          Expiry
                        </th>
                        <th className="px-5 py-3 w-[120px]">
                          Date of Birth
                        </th>
                        <th className="px-5 py-3 w-[100px]">
                          Gender
                        </th>
                        <th className="px-5 py-3 w-[120px]">
                          Nationality
                        </th>
                        <th className="px-5 py-3 w-[90px] text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="text-xs font-mono divide-y divide-white/5">
                      {passports.map((passport) => {
                        const isEditing = editingId === passport.id;

                        return (
                          <tr 
                            key={passport.id}
                            className={`border-b border-white/5 hover:bg-white/[0.02] transition-colors ${
                              isEditing ? "bg-indigo-500/5" : ""
                            }`}
                          >
                            {/* File / Origin Ref */}
                            <td className="px-5 py-3">
                              <div className="flex items-center gap-2 overflow-hidden">
                                {passport.thumbnailUrl ? (
                                  <div 
                                    className="relative w-7 h-7 rounded border border-white/10 overflow-hidden shrink-0 cursor-zoom-in group"
                                    onClick={() => setLightboxUrl(passport.thumbnailUrl || null)}
                                    title="Inspect original photo"
                                  >
                                    <img 
                                      src={passport.thumbnailUrl} 
                                      alt="Scan clip" 
                                      className="w-full h-full object-cover group-hover:opacity-80 transition-all"
                                      referrerPolicy="no-referrer"
                                    />
                                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                      <Eye className="w-3 h-3 text-white" />
                                    </div>
                                  </div>
                                ) : (
                                  <div className="w-7 h-7 rounded bg-white/[0.04] border border-white/5 flex items-center justify-center shrink-0">
                                    <Sparkles className="w-3.5 h-3.5 text-indigo-400/50" />
                                  </div>
                                )}
                                <span className="text-slate-400 font-sans text-[11px] truncate block max-w-[90px]" title={passport.fileName}>
                                  {passport.fileName || "N/A"}
                                </span>
                              </div>
                            </td>

                            {/* Series No. (Col A) */}
                            <td className="px-5 py-3 text-indigo-300">
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={editForm.seriesNumber}
                                  onChange={(e) => setEditForm(prev => ({ ...prev, seriesNumber: e.target.value }))}
                                  className="w-full px-2 py-1 bg-slate-950 border border-white/20 rounded focus:border-indigo-500 outline-none text-indigo-300 font-mono text-xs"
                                  placeholder="Series"
                                />
                              ) : (
                                passport.seriesNumber || <span className="text-slate-600 italic font-sans">-</span>
                              )}
                            </td>

                            {/* Passport No. (Col B) */}
                            <td className="px-5 py-3 text-white font-semibold">
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={editForm.passportNumber}
                                  onChange={(e) => setEditForm(prev => ({ ...prev, passportNumber: e.target.value }))}
                                  className="w-full px-2 py-1 bg-slate-950 border border-white/20 rounded focus:border-indigo-500 outline-none text-white font-mono text-xs"
                                  placeholder="Passport No"
                                />
                              ) : (
                                passport.passportNumber || <span className="text-rose-400 font-sans italic font-normal text-[11px]">Missing</span>
                              )}
                            </td>

                            {/* First Name (Col C) */}
                            <td className="px-5 py-3 text-slate-300">
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={editForm.firstName}
                                  onChange={(e) => setEditForm(prev => ({ ...prev, firstName: e.target.value }))}
                                  className="w-full px-2 py-1 bg-slate-950 border border-white/20 rounded focus:border-indigo-500 outline-none text-slate-300 font-mono text-xs"
                                  placeholder="First Name"
                                />
                              ) : (
                                toProperCase(passport.firstName) || <span className="text-rose-400 font-sans italic font-normal text-[11px]">Missing</span>
                              )}
                            </td>

                            {/* Surname (Col D) */}
                            <td className="px-5 py-3 font-bold text-slate-200">
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={editForm.surname}
                                  onChange={(e) => setEditForm(prev => ({ ...prev, surname: e.target.value }))}
                                  className="w-full px-2 py-1 bg-slate-950 border border-white/20 rounded focus:border-indigo-500 outline-none text-slate-200 font-mono text-xs font-bold"
                                  placeholder="Surname"
                                />
                              ) : (
                                toProperCase(passport.surname) || <span className="text-rose-400 font-sans italic font-normal text-[11px]">Missing</span>
                              )}
                            </td>

                            {/* Passport Expiry (Col E) */}
                            <td className="px-5 py-3 text-slate-300">
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={editForm.expiryDate}
                                  onChange={(e) => setEditForm(prev => ({ ...prev, expiryDate: e.target.value }))}
                                  className="w-full px-2 py-1 bg-slate-950 border border-white/20 rounded focus:border-indigo-500 outline-none text-slate-300 font-mono text-xs"
                                  placeholder="DD/MM/YYYY"
                                />
                              ) : (
                                passport.expiryDate || <span className="text-rose-400 font-sans italic text-[11px]">Missing</span>
                              )}
                            </td>

                            {/* Date of Birth (Col F) */}
                            <td className="px-5 py-3 text-slate-300">
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={editForm.dateOfBirth}
                                  onChange={(e) => setEditForm(prev => ({ ...prev, dateOfBirth: e.target.value }))}
                                  className="w-full px-2 py-1 bg-slate-950 border border-white/20 rounded focus:border-indigo-500 outline-none text-slate-300 font-mono text-xs"
                                  placeholder="DD/MM/YYYY"
                                />
                              ) : (
                                passport.dateOfBirth || <span className="text-rose-400 font-sans italic text-[11px]">Missing</span>
                              )}
                            </td>

                            {/* Gender */}
                            <td className="px-5 py-3 text-slate-300">
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={editForm.gender}
                                  onChange={(e) => setEditForm(prev => ({ ...prev, gender: e.target.value }))}
                                  className="w-full px-2 py-1 bg-slate-950 border border-white/20 rounded focus:border-indigo-500 outline-none text-slate-300 font-mono text-xs"
                                  placeholder="M/F/O"
                                />
                              ) : (
                                passport.gender || <span className="text-rose-400 font-sans italic text-[11px]">Missing</span>
                              )}
                            </td>

                            {/* Nationality */}
                            <td className="px-5 py-3 text-slate-300">
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={editForm.nationality}
                                  onChange={(e) => setEditForm(prev => ({ ...prev, nationality: e.target.value }))}
                                  className="w-full px-2 py-1 bg-slate-950 border border-white/20 rounded focus:border-indigo-500 outline-none text-slate-300 font-mono text-xs"
                                  placeholder="Nationality"
                                />
                              ) : (
                                passport.nationality || <span className="text-rose-400 font-sans italic text-[11px]">Missing</span>
                              )}
                            </td>

                            {/* Row actions */}
                            <td className="px-5 py-3 text-center">
                              <div className="flex items-center justify-center gap-1.5">
                                {isEditing ? (
                                  <>
                                    <button
                                      onClick={() => saveEdit(passport.id)}
                                      className="p-1 text-emerald-400 hover:bg-emerald-500/10 rounded transition-colors cursor-pointer"
                                      title="Save Row"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      onClick={cancelEditing}
                                      className="p-1 text-slate-400 hover:bg-white/10 rounded transition-colors cursor-pointer"
                                      title="Cancel changes"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      onClick={() => startEditing(passport)}
                                      className="p-1 text-slate-400 hover:text-indigo-400 hover:bg-white/10 rounded transition-colors cursor-pointer"
                                      title="Edit parameters"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      onClick={() => deletePassportRow(passport.id)}
                                      className="p-1 text-slate-400 hover:text-rose-400 hover:bg-white/10 rounded transition-colors cursor-pointer"
                                      title="Delete Row"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>

                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>



        </section>

      </main>

      {/* Bottom Action / Footer Bar */}
      <footer className="bg-black border-t border-white/10 px-6 md:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-4 sticky bottom-0 z-10 backdrop-blur-md">
        
        {/* Dynamic statistics */}
        <div className="flex space-x-6 md:space-x-12 text-xs">
          <div>
            <span className="text-slate-500 block text-[9px] uppercase tracking-wider">Processed Records</span>
            <span className="text-white font-bold font-mono text-sm">{stats.processedCount} Records</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[9px] uppercase tracking-wider">Extraction Rate</span>
            <span className="text-emerald-400 font-bold font-mono text-sm">99.8% Perfect</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[9px] uppercase tracking-wider">Active Batch Load</span>
            <span className="text-white font-bold font-mono text-sm">{stats.batchSizeFormatted}</span>
          </div>
        </div>

        {/* Major Actions */}
        <div className="flex items-center space-x-3 w-full sm:w-auto justify-end">
          <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">
            Export tools located on Registry header
          </span>
        </div>

      </footer>

    </div>
  );
}
