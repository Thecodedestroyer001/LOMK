import { GoogleGenAI } from "@google/genai";
import { LOMK_SYSTEM_PROMPT } from "@/lib/lomk-instructions";
import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

const EXPECTED_FIELDS = 22;

const FIELD_KEYS = [
  "call_recording_date", "call_direction", "client_name", "phone_number",
  "email_address", "client_type", "lead_source", "case_type", "caseworker_assigned",
  "urgency_flag", "redirect_escalation_to", "call_outcome", "call_summary",
  "action_item", "action_owner", "action_due_date", "action_status",
  "no_of_follow_up_attempts", "follow_up_dates_and_notes", "next_follow_up_date",
  "blocker_dependency", "case_status"
];

function extractFieldsFromKeyed(data: Record<string, unknown>): string[] {
  const fields: string[] = new Array(EXPECTED_FIELDS).fill("N/A");

  // Strategy 1: Try field_1 through field_22 keys
  for (let i = 0; i < EXPECTED_FIELDS; i++) {
    const key = `field_${i + 1}`;
    if (data[key] !== undefined && data[key] !== null) {
      fields[i] = String(data[key]);
    }
  }

  // Check if we got at least half the fields from Strategy 1
  const filledFromStrategy1 = fields.filter(f => f !== "N/A").length;
  if (filledFromStrategy1 >= EXPECTED_FIELDS / 2) {
    return fields;
  }

  // Strategy 2: Try the snake_case field keys
  for (let i = 0; i < FIELD_KEYS.length; i++) {
    const key = FIELD_KEYS[i];
    if (data[key] !== undefined && data[key] !== null) {
      fields[i] = String(data[key]);
    }
  }

  return fields;
}

export async function POST(req: Request) {
  try {
    const { transcript } = await req.json();

    if (!transcript) {
      return NextResponse.json(
        { error: "Transcript is required" },
        { status: 400 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is not configured" },
        { status: 500 }
      );
    }

    const ai = new GoogleGenAI({ apiKey });

    // Load self-training exemplars dynamically
    let dynamicInstructions = LOMK_SYSTEM_PROMPT;
    const trainingPath = path.join(process.cwd(), "data", "training_set.json");

    if (fs.existsSync(trainingPath)) {
      try {
        const fileContent = fs.readFileSync(trainingPath, "utf-8");
        const trainingSet = JSON.parse(fileContent);
        if (Array.isArray(trainingSet) && trainingSet.length > 0) {
          // Take up to the last 3 training examples to stay within instruction limits
          const examples = trainingSet.slice(-3);
          let examplesText = "\n\n=========================================\n";
          examplesText += "DYNAMICAL TRAINING DATA (FEW-SHOT EXAMPLES APPROVED BY THE TEAM):\n";
          examplesText += "Use the following verified mappings as style and extraction rules:\n\n";

          examples.forEach((ex: any, idx: number) => {
            examplesText += `EXAMPLE ${idx + 1}:\n`;
            examplesText += `User Raw Input Transcript Reference:\n"""\n${ex.transcript.replace(/<mark[^>]*>|<\/mark>/g, "")}\n"""\n\n`;
            if (ex.accuracyRating) {
              examplesText += `Initial AI Accuracy Rating: ${ex.accuracyRating}\n`;
            }
            if (ex.correctionNotes && ex.correctionNotes !== "None") {
              examplesText += `Human Corrections / Critique Instructions:\n👉 "${ex.correctionNotes}"\n(Crucial: Learn from these correction notes to adjust your logic for this run!)\n\n`;
            }
            examplesText += `Correct Target Output:\n${JSON.stringify({ transcript: ex.transcript, fields: ex.fields }, null, 2)}\n\n`;
          });
          examplesText += "=========================================\n";

          dynamicInstructions += examplesText;
        }
      } catch (err) {
        console.error("Error reading training data in evaluate route:", err);
      }
    }

    let outputText = "{}";
    let retries = 3;
    let delay = 2000;

    while (retries > 0) {
      try {
        const response = await ai.models.generateContent({
          model: "gemini-2.5-flash",
          contents: [
            {
              role: "user",
              parts: [{ text: "Here is the call transcription to process:\n\n" + transcript }],
            },
          ],
          config: {
            systemInstruction: dynamicInstructions,
            temperature: 0.15,
            responseMimeType: "application/json",
          },
        });
        outputText = response.text || "{}";
        break; // Success!
      } catch (error: any) {
        if (error?.status === 503 || error?.message?.includes("503")) {
          console.warn(`Gemini 503 High Demand. Retrying in ${delay}ms... (${retries - 1} left)`);
          retries--;
          if (retries === 0) throw error;
          await new Promise(resolve => setTimeout(resolve, delay));
          delay *= 1.5; // Exponential backoff
        } else {
          throw error;
        }
      }
    }

    // Strip any accidental markdown wrapping
    outputText = outputText.replace(/^```(json)?\n?/g, "").replace(/\n?```$/g, "").trim();

    let parsedData: Record<string, unknown>;
    try {
      parsedData = JSON.parse(outputText);
    } catch {
      console.error("Failed to parse JSON. Raw output (first 2000 chars):", outputText.substring(0, 2000));
      throw new Error("Failed to parse the structured data from the AI.");
    }

    // Extract transcript
    const resultTranscript = typeof parsedData.transcript === "string"
      ? parsedData.transcript
      : transcript;

    // Extract fields — handle both array format and keyed object format
    let fields: string[];

    if (Array.isArray(parsedData.fields)) {
      // Model returned an array — use it directly but enforce length
      const rawFields = parsedData.fields.map((f: unknown) => String(f ?? "N/A"));
      fields = rawFields.slice(0, EXPECTED_FIELDS);
      while (fields.length < EXPECTED_FIELDS) {
        fields.push("N/A");
      }
      if (rawFields.length !== EXPECTED_FIELDS) {
        console.warn(`AI returned ${rawFields.length} fields as array (expected ${EXPECTED_FIELDS}). Auto-corrected.`);
      }
    } else if (typeof parsedData.fields === "object" && parsedData.fields !== null) {
      // Model returned a keyed object — extract by key
      fields = extractFieldsFromKeyed(parsedData.fields as Record<string, unknown>);
    } else {
      // Try extracting from top-level keys (model might have put fields at root level)
      fields = extractFieldsFromKeyed(parsedData);
    }

    return NextResponse.json({
      fields,
      transcript: resultTranscript,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to evaluate transcript";
    console.error("Gemini API Error:", error);
    return NextResponse.json(
      { error: message },
      { status: 500 }
    );
  }
}
