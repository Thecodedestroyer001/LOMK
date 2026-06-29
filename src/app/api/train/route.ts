import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

export async function POST(req: Request) {
  try {
    const { transcript, fields, accuracyRating, correctionNotes } = await req.json();

    if (!transcript || !fields) {
      return NextResponse.json(
        { error: "Transcript and fields are required" },
        { status: 400 }
      );
    }

    const dataDir = path.join(process.cwd(), "data");
    const filePath = path.join(dataDir, "training_set.json");

    // Ensure the data directory exists
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }

    let trainingSet: Array<{ 
      transcript: string; 
      fields: Record<string, string>; 
      accuracyRating?: string;
      correctionNotes?: string;
      timestamp: string; 
    }> = [];

    if (fs.existsSync(filePath)) {
      try {
        const fileContent = fs.readFileSync(filePath, "utf-8");
        trainingSet = JSON.parse(fileContent);
      } catch (err) {
        console.error("Error reading training_set.json, resetting file:", err);
      }
    }

    trainingSet.push({
      transcript,
      fields,
      accuracyRating: accuracyRating || "N/A",
      correctionNotes: correctionNotes || "None",
      timestamp: new Date().toISOString(),
    });

    fs.writeFileSync(filePath, JSON.stringify(trainingSet, null, 2), "utf-8");

    return NextResponse.json({ success: true, count: trainingSet.length });
  } catch (error: any) {
    console.error("Training endpoint error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to save training exemplar" },
      { status: 500 }
    );
  }
}
