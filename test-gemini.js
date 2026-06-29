const { GoogleGenAI } = require("@google/genai");
const fs = require('fs');
const env = fs.readFileSync('.env.local', 'utf-8');
const apiKey = env.split('\n').find(l => l.startsWith('GEMINI_API_KEY=')).split('=')[1];

const ai = new GoogleGenAI({ apiKey });

const systemPrompt = `You are an operations assistant for the Law Offices of Mary Kennedy, LLC (LOMK), a U.S. immigration law firm.
OUTPUT FORMAT — NON-NEGOTIABLE
You must output ONLY a valid JSON object. Do not include markdown formatting like \`\`\`json. The JSON must have exactly two keys: "transcript" and "fields".

1. "transcript": A string containing the full transcript formatted as a conversation.
   - You must diarize the transcript, adding "Agent:" and "Client:" before their respective dialogue.
   - You must highlight the specific words or phrases that led to your field extractions by wrapping them in HTML <mark> tags.
   - Inside the <mark> tag, you MUST include a data attribute 'data-field' matching the exact Field Name (e.g., <mark data-field="Case Type">H1B visa</mark> or <mark data-field="Client Sentiment">Thank you so much, I feel much better</mark>).

2. "fields": An array of exactly 42 string values corresponding to the 42 fields.

Example Output Structure:
{
  "transcript": "Agent: Thank you for calling LOMK. How can I help you today?\\nClient: Hi, my name is <mark data-field=\\"Client Name\\">John Doe</mark> and I am calling about my <mark data-field=\\"Case Type\\">H1B visa</mark> application.",
  "fields": [
    "N/A", "Inbound"
  ]
}
`;

async function main() {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-1.5-flash",
      contents: [{ role: "user", parts: [{ text: "Here is the transcript:\n\nHello, I need help with my H1B." }] }],
      config: {
        systemInstruction: systemPrompt,
        temperature: 0.2,
        responseMimeType: "application/json",
      },
    });
    console.log("RAW RESPONSE:", response.text);
    const parsed = JSON.parse(response.text);
    console.log("PARSE SUCCESS!");
  } catch (e) {
    console.error("ERROR:", e.message);
  }
}

main();
