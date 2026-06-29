"use client";

import { useState, useRef, useEffect } from "react";
import { 
  UploadCloud, 
  FileAudio, 
  Loader2, 
  CheckCircle2, 
  ClipboardCopy, 
  FileText, 
  AlertTriangle,
  Brain,
  Save,
  Check,
  Edit2
} from "lucide-react";
import clsx from "clsx";

const FIELD_NAMES = [
  "Date (DD/MM/YYYY)",
  "Call Direction",
  "Client Name",
  "Phone Number",
  "Email Address",
  "Client Type",
  "Lead Source (New Client Only)",
  "Case Type",
  "Caseworker Assigned",
  "Urgency Flag",
  "Redirect / Escalation To",
  "Call Outcome",
  "Call Summary (2 to 3 lines)",
  "Action Item",
  "Action Owner",
  "Action Due Date (DD/MM/YYYY)",
  "Action Status",
  "No. of Follow-Up Attempts",
  "Follow-Up Dates and Notes",
  "Next Follow-Up Date",
  "Blocker / Dependency",
  "Case Status"
];

// Helper to determine dropdown options for fields that have specific allowed values
const FIELD_OPTIONS: Record<number, string[]> = {
  1: ["Inbound", "Outbound"], // Call Direction (0-indexed: index 1)
  5: ["New Client", "Existing Client", "Others"], // Client Type (index 5)
  9: ["Yes", "No"], // Urgency Flag (index 9)
  16: ["Open", "In Progress", "Completed", "Cancelled"], // Action Status (index 16)
};

export default function LOMKPanel() {
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<"idle" | "transcribing" | "evaluating" | "done" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [transcript, setTranscript] = useState("");
  const [extractedFields, setExtractedFields] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const [trainingStatus, setTrainingStatus] = useState<"idle" | "saving" | "success" | "error">("idle");
  const [hoveredField, setHoveredField] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [feedbackRating, setFeedbackRating] = useState("100% Accurate");
  const [feedbackNotes, setFeedbackNotes] = useState("");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);

  // Toggle highlighting in the transcript when a field is hovered
  useEffect(() => {
    if (!transcriptRef.current) return;

    const allMarks = transcriptRef.current.querySelectorAll("mark") as NodeListOf<HTMLElement>;
    allMarks.forEach(mark => {
      mark.classList.remove("highlighted");
      mark.style.backgroundColor = "transparent";
      mark.style.color = "inherit";
      mark.style.borderBottom = "2px dashed #cbd5e1";
      mark.style.transition = "all 0.2s";
    });

    if (hoveredField) {
      const targetMarks = transcriptRef.current.querySelectorAll(`mark[data-field="${hoveredField}"]`) as NodeListOf<HTMLElement>;
      targetMarks.forEach(mark => {
        mark.classList.add("highlighted");
        mark.style.backgroundColor = "#fef08a"; // yellow-200
        mark.style.color = "#854d0e"; // yellow-800
        mark.style.borderColor = "#eab308"; // yellow-500
        mark.style.fontWeight = "500";
        mark.style.borderRadius = "2px";
        mark.style.padding = "0 2px";
      });
    }
  }, [hoveredField, transcript]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setFile(e.dataTransfer.files[0]);
    }
  };

  const processAudio = async () => {
    if (!file) return;

    try {
      setStatus("transcribing");
      setErrorMessage("");
      setTrainingStatus("idle");

      const formData = new FormData();
      formData.append("file", file);

      const transcribeRes = await fetch("/api/transcribe", {
        method: "POST",
        body: formData,
      });

      const transcribeData = await transcribeRes.json();

      if (!transcribeRes.ok) {
        throw new Error(transcribeData.error || "Failed to transcribe audio");
      }

      const transcriptText = typeof transcribeData.text === "string"
        ? transcribeData.text
        : transcribeData.text?.text || "";

      setTranscript(transcriptText);

      setStatus("evaluating");
      const evalRes = await fetch("/api/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript: transcriptText }),
      });

      const evalData = await evalRes.json();

      if (!evalRes.ok) {
        throw new Error(evalData.error || "Failed to evaluate transcript");
      }

      let styledTranscript = evalData.transcript || transcriptText;
      styledTranscript = styledTranscript.replace(
        /(Agent:)/g, 
        '<strong class="text-indigo-600 bg-indigo-50 px-1 rounded">$1</strong>'
      );
      styledTranscript = styledTranscript.replace(
        /(Client:)/g, 
        '<strong class="text-emerald-600 bg-emerald-50 px-1 rounded">$1</strong>'
      );

      setExtractedFields(evalData.fields || new Array(FIELD_NAMES.length).fill("N/A"));
      setTranscript(styledTranscript);
      setStatus("done");
    } catch (err: any) {
      console.error(err);
      setStatus("error");
      setErrorMessage(err.message || "An unexpected error occurred.");
    }
  };

  const handleFieldChange = (index: number, val: string) => {
    const updated = [...extractedFields];
    updated[index] = val;
    setExtractedFields(updated);
  };

  const saveAndTrainModel = async () => {
    try {
      setTrainingStatus("saving");
      setIsModalOpen(false); // Close modal when starting save process
      
      const fieldsObj: Record<string, string> = {};
      extractedFields.forEach((val, idx) => {
        fieldsObj[`field_${idx + 1}`] = val;
      });

      const response = await fetch("/api/train", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript,
          fields: fieldsObj,
          accuracyRating: feedbackRating,
          correctionNotes: feedbackNotes || "None",
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to submit training data");
      }

      setTrainingStatus("success");
      setFeedbackNotes(""); // Reset feedback notes
      setTimeout(() => setTrainingStatus("idle"), 3000);
    } catch (err) {
      console.error(err);
      setTrainingStatus("error");
    }
  };

  const copyToClipboard = async () => {
    try {
      const tabSeparated = extractedFields.join("\t");
      await navigator.clipboard.writeText(tabSeparated);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy", err);
    }
  };

  const startNewAnalysis = () => {
    setFile(null);
    setStatus("idle");
    setTranscript("");
    setExtractedFields([]);
    setErrorMessage("");
    setTrainingStatus("idle");
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans p-6 md:p-12">
      <div className="max-w-7xl mx-auto space-y-8">

        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-center justify-between border-b border-slate-200 pb-6 gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
              LOMK Call Tracker
              <span className="text-xs bg-indigo-100 text-indigo-800 font-medium px-2 py-0.5 rounded-full flex items-center gap-1">
                <Brain className="w-3 h-3" /> Self-Training Mode
              </span>
            </h1>
            <p className="text-slate-500 mt-1">Upload front desk call recordings to extract 22 key metrics and train the model.</p>
          </div>
          {status === "done" && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={startNewAnalysis}
                className="flex items-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 px-4 py-2.5 rounded-lg font-medium transition-colors shadow-sm"
              >
                Analyze Another Call
              </button>

              <button
                onClick={() => setIsModalOpen(true)}
                disabled={trainingStatus === "saving"}
                className={clsx(
                  "flex items-center gap-2 px-5 py-2.5 rounded-lg font-medium transition-all shadow-sm border",
                  trainingStatus === "success" 
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200" 
                    : trainingStatus === "error"
                    ? "bg-red-50 text-red-700 border-red-200"
                    : "bg-indigo-600 hover:bg-indigo-700 text-white border-transparent"
                )}
              >
                {trainingStatus === "saving" && <Loader2 className="w-5 h-5 animate-spin" />}
                {trainingStatus === "success" && <Check className="w-5 h-5" />}
                {trainingStatus === "idle" && <Brain className="w-5 h-5" />}
                {trainingStatus === "success" ? "Saved & Trained!" : trainingStatus === "saving" ? "Training..." : "Save & Train Model"}
              </button>

              <button
                onClick={copyToClipboard}
                className="flex items-center gap-2 bg-slate-800 hover:bg-slate-900 text-white px-5 py-2.5 rounded-lg font-medium transition-colors shadow-sm"
              >
                {copied ? <CheckCircle2 className="w-5 h-5 text-emerald-400" /> : <ClipboardCopy className="w-5 h-5" />}
                {copied ? "Copied Row to Clipboard" : "Copy to Excel"}
              </button>
            </div>
          )}
        </header>

        {/* Upload Zone (Hidden when evaluating or done) */}
        {status !== "done" && status !== "evaluating" && (
          <div className="max-w-2xl mx-auto mt-12">
            <div
              onDragOver={handleDragOver}
              onDrop={handleDrop}
              className={clsx(
                "border-2 border-dashed rounded-2xl p-12 text-center transition-all duration-200",
                file ? "border-indigo-500 bg-indigo-50/50" : "border-slate-300 hover:border-slate-400 bg-white"
              )}
            >
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileSelect}
                className="hidden"
                accept="audio/*"
              />

              {!file ? (
                <div className="flex flex-col items-center gap-4 cursor-pointer" onClick={() => fileInputRef.current?.click()}>
                  <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center">
                    <UploadCloud className="w-8 h-8 text-slate-500" />
                  </div>
                  <div className="flex flex-col items-center">
                    <p className="text-lg font-medium">Click to upload or drag and drop</p>
                    <p className="text-slate-500 mt-1">MP3, M4A, WAV (Max 25MB recommended)</p>
                    <button 
                      type="button" 
                      onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
                      className="mt-4 px-5 py-2 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold rounded-lg transition-colors border border-slate-300 shadow-sm cursor-pointer"
                    >
                      Select Audio File
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-4">
                  <div className="w-16 h-16 rounded-full bg-indigo-100 flex items-center justify-center">
                    <FileAudio className="w-8 h-8 text-indigo-600" />
                  </div>
                  <div>
                    <p className="text-lg font-medium">{file.name}</p>
                    <p className="text-slate-500 mt-1">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
                  </div>

                  <div className="mt-6 flex gap-3">
                    <button
                      onClick={() => setFile(null)}
                      disabled={status === "transcribing"}
                      className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg font-medium transition-colors disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={processAudio}
                      disabled={status === "transcribing"}
                      className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-medium shadow-sm transition-colors disabled:opacity-50 flex items-center gap-2"
                    >
                      {status === "transcribing" ? (
                        <><Loader2 className="w-5 h-5 animate-spin" /> Processing...</>
                      ) : "Analyze Call"}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Status Messages */}
            {status === "transcribing" && (
              <div className="mt-6 flex items-center justify-center gap-3 text-indigo-600 bg-indigo-50 p-4 rounded-lg">
                <Loader2 className="w-5 h-5 animate-spin" />
                <p className="font-medium">Step 1/2: Transcribing audio using Groq Whisper...</p>
              </div>
            )}

            {status === "error" && (
              <div className="mt-6 flex items-start gap-3 text-red-600 bg-red-50 p-4 rounded-lg border border-red-100">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium">Error processing file</p>
                  <p className="text-sm mt-1">{errorMessage}</p>
                  <p className="text-sm mt-2 font-mono bg-red-100 px-2 py-1 rounded inline-block">
                    Check if API keys are set in .env.local
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Results View */}
        {(status === "done" || status === "evaluating") && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">

            {/* Left: Transcript */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden flex flex-col h-[calc(100vh-12rem)]">
              <div className="p-4 border-b border-slate-100 bg-slate-50 flex items-center gap-2">
                <FileText className="w-5 h-5 text-slate-500" />
                <h2 className="font-semibold text-slate-800">
                  {status === "evaluating" ? "Raw Transcription (Pending Formatting)" : "Call Transcription"}
                </h2>
              </div>
              <div
                ref={transcriptRef}
                className="p-6 overflow-y-auto grow text-slate-700 whitespace-pre-wrap leading-relaxed text-sm [&>mark]:transition-all [&>mark]:duration-200"
                dangerouslySetInnerHTML={{ __html: transcript }}
              />
            </div>

            {/* Right: Extracted Data */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden flex flex-col h-[calc(100vh-12rem)]">
              {status === "evaluating" ? (
                <div className="flex flex-col items-center justify-center h-full p-8 text-center bg-slate-50/50">
                  <div className="bg-emerald-100 p-4 rounded-full mb-6">
                    <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
                  </div>
                  <h3 className="text-xl font-bold text-slate-800">Evaluating Transcript</h3>
                  <p className="text-slate-500 mt-2 max-w-sm">
                    Gemini is currently extracting the 22 fields based on LOMK's instructions...
                  </p>
                </div>
              ) : (
                <>
                  <div className="p-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                      <h2 className="font-semibold text-slate-800">Extracted Fields ({extractedFields.length}/22)</h2>
                    </div>
                    <span className="text-xs text-slate-400 flex items-center gap-1">
                      <Edit2 className="w-3 h-3" /> Inline Editing Enabled
                    </span>
                  </div>
                  <div className="p-0 overflow-y-auto grow">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 shadow-sm z-10">
                        <tr>
                          <th className="px-4 py-3 font-semibold text-slate-600 w-12 text-center border-r border-slate-200">#</th>
                          <th className="px-4 py-3 font-semibold text-slate-600 w-1/3 border-r border-slate-200">Field Name</th>
                          <th className="px-4 py-3 font-semibold text-slate-600">Extracted Value (Editable)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {extractedFields.map((val, index) => {
                          const fieldName = FIELD_NAMES[index] || `Unknown Field ${index + 1}`;
                          const options = FIELD_OPTIONS[index];

                          return (
                            <tr
                              key={index}
                              className="hover:bg-indigo-50/50 transition-colors"
                              onMouseEnter={() => setHoveredField(fieldName)}
                              onMouseLeave={() => setHoveredField(null)}
                            >
                              <td className="px-4 py-3 text-slate-400 text-center font-mono border-r border-slate-100">{index + 1}</td>
                              <td className="px-4 py-3 font-medium text-slate-700 border-r border-slate-100">
                                {fieldName}
                              </td>
                              <td className="px-4 py-2 text-slate-800">
                                {options ? (
                                  <select
                                    value={val}
                                    onChange={(e) => handleFieldChange(index, e.target.value)}
                                    className="w-full bg-white border border-slate-200 rounded px-2 py-1 text-sm focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                                  >
                                    <option value="N/A">N/A</option>
                                    <option value="Not Applicable">Not Applicable</option>
                                    {options.map((opt) => (
                                      <option key={opt} value={opt}>
                                        {opt}
                                      </option>
                                    ))}
                                  </select>
                                ) : fieldName.includes("Summary") || fieldName.includes("Notes") ? (
                                  <textarea
                                    value={val === "N/A" ? "" : val}
                                    placeholder="N/A"
                                    onChange={(e) => handleFieldChange(index, e.target.value || "N/A")}
                                    rows={2}
                                    className="w-full bg-white border border-slate-200 rounded px-2 py-1 text-sm focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 resize-y"
                                  />
                                ) : (
                                  <input
                                    type="text"
                                    value={val === "N/A" ? "" : val}
                                    placeholder="N/A"
                                    onChange={(e) => handleFieldChange(index, e.target.value || "N/A")}
                                    className="w-full bg-white border border-slate-200 rounded px-2 py-1 text-sm focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                                  />
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

          </div>
        )}

      </div>

      {/* Critique Feedback Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-6 shadow-xl space-y-6 animate-in fade-in zoom-in-95 duration-200">
            <div>
              <h3 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <Brain className="w-5 h-5 text-indigo-600 animate-pulse" />
                Train the AI Model
              </h3>
              <p className="text-sm text-slate-500 mt-1">
                Provide critique on this call extraction. Your corrections and ratings will teach the AI what to watch out for next time.
              </p>
            </div>

            <div className="space-y-4">
              {/* Rating Select */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Initial AI Accuracy
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {["100% Accurate", "Needed Minor Fixes", "Needed Major Fixes"].map((rating) => (
                    <button
                      key={rating}
                      type="button"
                      onClick={() => setFeedbackRating(rating)}
                      className={clsx(
                        "py-2 px-3 text-xs font-semibold rounded-lg border transition-all cursor-pointer text-center",
                        feedbackRating === rating
                          ? "bg-indigo-50 border-indigo-600 text-indigo-700 shadow-sm"
                          : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                      )}
                    >
                      {rating}
                    </button>
                  ))}
                </div>
              </div>

              {/* Correction notes */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Corrections / Critique Instructions (Optional)
                </label>
                <textarea
                  value={feedbackNotes}
                  onChange={(e) => setFeedbackNotes(e.target.value)}
                  placeholder="e.g. Balakrishnan is the parent/caller client, Naveen is the son/applicant. The model incorrectly set Naveen as the client name. Corrected the email spelling to pdbalki@gmail.com."
                  rows={4}
                  className="w-full text-sm border border-slate-200 rounded-lg p-3 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 rounded-lg transition-colors border border-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveAndTrainModel}
                className="px-5 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-sm transition-colors cursor-pointer"
              >
                Submit & Train Model
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
