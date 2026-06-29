import Groq, { toFile } from "groq-sdk";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "GROQ_API_KEY is not configured" },
        { status: 500 }
      );
    }

    const groq = new Groq({ apiKey });

    // Ensure the file has a valid, lowercase extension for Groq
    const fileExtension = file.name.split('.').pop()?.toLowerCase();
    const validExtensions = ['flac', 'mp3', 'mp4', 'mpeg', 'mpga', 'm4a', 'ogg', 'opus', 'wav', 'webm'];
    
    // We lowercase the entire filename because Groq's API is strictly case-sensitive 
    // about the extension in the multipart form data.
    let filename = file.name.toLowerCase();
    if (!fileExtension || !validExtensions.includes(fileExtension)) {
      filename = "audio.mp3";
    }

    // Convert to Buffer and use toFile to ensure compatibility with Groq SDK
    const buffer = Buffer.from(await file.arrayBuffer());
    const groqFile = await toFile(buffer, filename, { type: file.type || "audio/mpeg" });

    // Send to Groq for extremely fast transcription using Whisper
    const transcription = await groq.audio.transcriptions.create({
      file: groqFile,
      model: "whisper-large-v3", // Using the standard large model for better accuracy
      response_format: "text",
      language: "en", // Assuming English for LOMK front desk, helps with accuracy
      prompt: "Law Offices of Mary Kennedy, LOMK, H-1B, H-4, EAD, PERM, caseworker, visa, consultation, immigration, front desk, Akash, Rish, I-797, I-797A, I-797C, I-94, Notice of Action, Change of Status, Balakrishnan, Naveen, Sreenath.",
    });

    return NextResponse.json({ text: transcription });
  } catch (error: any) {
    console.error("Groq Transcription Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to transcribe audio" },
      { status: 500 }
    );
  }
}
