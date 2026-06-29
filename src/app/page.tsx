"use client";

import { useState, useRef, useEffect } from "react";
import { UploadCloud, FileAudio, Loader2, CheckCircle2, ClipboardCopy, FileText, AlertTriangle } from "lucide-react";
import clsx from "clsx";

const FIELD_NAMES = [
  "Call Recording Date", "Call Type", "Call Duration", "Front Desk Person Name",
  "Client Name", "Client Phone Number", "Client Email", "New Client / Existing Client", "Source",
  "Case Number", "Case Type", "Caseworker Assigned", "Last Update Given to Client",
  "Enquiry Details", "Call Summary",
  "Front Desk Action Required", "Client Action Required", "Follow Up Required", "Follow Up Deadline", "Follow Up Status", "Escalation Required", "Escalation To",
  "Script / SOP Followed", "SOP Steps Missed", "Conversation Preparedness", "Conversation Start Greeting", "Conversation End Greeting", "Acknowledging Client Requirement / Empathy", "Answer Quality", "Hold Protocol Followed", "Next Step Communicated to Client", "Call Closed Properly", "Client Showed Signs of Concern or Anxiety", "Assurance / Reassurance Provided by Agent", "Paid Consultation Pitched", "Lead Source Asked", "Voicemail Left if No Answer",
  "Caseworker / Staff Unresponsiveness",
  "Tone / Conversation Check", "Client Sentiment", "Overall Call Quality Score", "Evaluator Notes"
];

export default function LOMKPanel() {
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<"idle" | "transcribing" | "evaluating" | "done" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [transcript, setTranscript] = useState("");
  const [extractedFields, setExtractedFields] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const [hoveredField, setHoveredField] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);

  // Toggle highlighting in the transcript when a field is hovered
  useEffect(() => {
    if (!transcriptRef.current) return;

    // First, clear all highlights
    const allMarks = transcriptRef.current.querySelectorAll("mark") as NodeListOf<HTMLElement>;
    allMarks.forEach(mark => {
      mark.classList.remove("highlighted");
      // Add base styling to all marks
      mark.style.backgroundColor = "transparent";
      mark.style.color = "inherit";
      mark.style.borderBottom = "2px dashed #cbd5e1";
      mark.style.transition = "all 0.2s";
    });

    if (hoveredField) {
      // Find matching marks and highlight them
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

      // 1. Transcribe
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

      setTranscript(transcriptText); // Initial raw transcript

      // 2. Evaluate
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
      // Add formatting to Agent and Client labels so they stand out
      styledTranscript = styledTranscript.replace(
        /(Agent:)/g, 
        '<strong class="text-indigo-600 bg-indigo-50 px-1 rounded">$1</strong>'
      );
      styledTranscript = styledTranscript.replace(
        /(Client:)/g, 
        '<strong class="text-emerald-600 bg-emerald-50 px-1 rounded">$1</strong>'
      );

      setExtractedFields(evalData.fields || []);
      setTranscript(styledTranscript); // Set the nicely diarized and highlighted one
      setStatus("done");
    } catch (err: any) {
      console.error(err);
      setStatus("error");
      setErrorMessage(err.message || "An unexpected error occurred.");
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

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans p-6 md:p-12">
      <div className="max-w-7xl mx-auto space-y-8">

        {/* Header */}
        <header className="flex items-center justify-between border-b border-slate-200 pb-6">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">LOMK Call Tracker</h1>
            <p className="text-slate-500 mt-1">Upload front desk calls to automatically extract tracker data.</p>
          </div>
          {status === "done" && (
            <button
              onClick={copyToClipboard}
              className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-lg font-medium transition-colors shadow-sm"
            >
              {copied ? <CheckCircle2 className="w-5 h-5" /> : <ClipboardCopy className="w-5 h-5" />}
              {copied ? "Copied Row to Clipboard" : "Copy to Excel"}
            </button>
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
                  <div>
                    <p className="text-lg font-medium">Click to upload or drag and drop</p>
                    <p className="text-slate-500 mt-1">MP3, M4A, WAV (Max 25MB recommended)</p>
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
                    Gemini 2.5 Flash is currently extracting all 42 fields based on LOMK's instructions...
                  </p>
                </div>
              ) : (
                <>
                  <div className="p-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                      <h2 className="font-semibold text-slate-800">Extracted Fields ({extractedFields.length}/42)</h2>
                    </div>
                  </div>
                  <div className="p-0 overflow-y-auto grow">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 shadow-sm z-10">
                    <tr>
                      <th className="px-4 py-3 font-semibold text-slate-600 w-12 text-center border-r border-slate-200">#</th>
                      <th className="px-4 py-3 font-semibold text-slate-600 w-1/3 border-r border-slate-200">Field Name</th>
                      <th className="px-4 py-3 font-semibold text-slate-600">Extracted Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {extractedFields.map((val, index) => {
                      const isFlagged = index === 41 && val !== "None" && val !== "N/A"; // Field 42 Evaluator Notes
                      const fieldName = FIELD_NAMES[index] || `Unknown Field ${index + 1}`;
                      return (
                        <tr
                          key={index}
                          className={clsx("hover:bg-indigo-50 transition-colors cursor-pointer", isFlagged && "bg-amber-50/50 hover:bg-amber-100")}
                          onMouseEnter={() => setHoveredField(fieldName)}
                          onMouseLeave={() => setHoveredField(null)}
                        >
                          <td className="px-4 py-3 text-slate-400 text-center font-mono border-r border-slate-100">{index + 1}</td>
                          <td className="px-4 py-3 font-medium text-slate-700 border-r border-slate-100">
                            {fieldName}
                          </td>
                          <td className="px-4 py-3 text-slate-800">
                            {isFlagged ? (
                              <span className="inline-flex bg-amber-100 text-amber-800 px-2 py-1 rounded text-xs font-semibold">
                                {val}
                              </span>
                            ) : (
                              val || <span className="text-slate-300 italic">Empty</span>
                            )}
                          </td>
                        </tr>
                      )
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
    </div>
  );
}
