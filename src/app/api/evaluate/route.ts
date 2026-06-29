import { GoogleGenAI } from "@google/genai";
import { LOMK_SYSTEM_PROMPT } from "@/lib/lomk-instructions";
import { NextResponse } from "next/server";

const EXPECTED_FIELDS = 42;

// Ordered field names matching the FIELD_NAMES array in the frontend
const FIELD_KEYS = [
  "call_recording_date", "call_type", "call_duration", "front_desk_person_name",
  "client_name", "client_phone_number", "client_email", "new_or_existing_client", "source",
  "case_number", "case_type", "caseworker_assigned", "last_update_given_to_client",
  "enquiry_details", "call_summary",
  "front_desk_action_required", "client_action_required", "follow_up_required", "follow_up_deadline", "follow_up_status", "escalation_required", "escalation_to",
  "script_sop_followed", "sop_steps_missed", "conversation_preparedness", "conversation_start_greeting", "conversation_end_greeting", "acknowledging_client_requirement_empathy", "answer_quality", "hold_protocol_followed", "next_step_communicated_to_client", "call_closed_properly", "client_showed_signs_of_concern_or_anxiety", "assurance_reassurance_provided_by_agent", "paid_consultation_pitched", "lead_source_asked", "voicemail_left_if_no_answer",
  "caseworker_staff_unresponsiveness",
  "tone_conversation_check", "client_sentiment", "overall_call_quality_score", "evaluator_notes"
];

function extractFieldsFromKeyed(data: Record<string, unknown>): string[] {
  const fields: string[] = new Array(EXPECTED_FIELDS).fill("N/A");

  // Strategy 1: Try field_1 through field_42 keys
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
            systemInstruction: LOMK_SYSTEM_PROMPT,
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
