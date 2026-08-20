import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";

// Load environment variables
dotenv.config();

// Lazily initialize the Google Gen AI client to prevent crashes if key is missing on startup
let aiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
      throw new Error("GEMINI_API_KEY is not configured. Please add your Gemini API key in the Settings > Secrets panel of AI Studio.");
    }
    aiClient = new GoogleGenAI({
      apiKey: apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiClient;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Increase payload limit to support high-resolution photo uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  // API endpoints
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", message: "Passport Scanner API is live." });
  });

  // Scan passport endpoint
  app.post("/api/scan-passport", async (req, res) => {
    try {
      const { image, mimeType, fileName } = req.body;

      if (!image) {
        return res.status(400).json({ error: "No image data provided" });
      }

      const client = getAiClient();

      // Ensure base64 string has no metadata prefix
      let base64Data = image;
      if (image.includes(";base64,")) {
        base64Data = image.split(";base64,")[1];
      }

      console.log(`Scanning image: ${fileName || "unnamed"} (${mimeType || "image/jpeg"}), length: ${base64Data.length}`);

      // Helper for exponential backoff retries with jitter
      const runWithRetry = async () => {
        let retries = 4;
        let delay = 1500; // start with 1.5s delay
        
        while (true) {
          try {
            return await client.models.generateContent({
              model: "gemini-3.1-flash-lite",
              contents: [
                {
                  inlineData: {
                    data: base64Data,
                    mimeType: mimeType || "image/jpeg",
                  },
                },
                {
                  text: `You are an expert passport and travel document scanner.
Your task is to accurately extract specific information from the uploaded passport image.
If some sections of the passport are blurry, check the Machine Readable Zone (MRZ) at the bottom (the two or three rows of text containing '<' symbols) to double-check names, document numbers, dates of birth, and expiry dates.

Please extract the following fields:
1. Series Number: Extract the Series, Booklet, Class, Type, or Document Series number if present. Many passports or identity cards designate a specific 'Series' or 'Booklet No.' separate from, or as a prefix to, the passport number itself (e.g. 'XX', 'AB', or digits). If there is a distinct series label, code, or a letters-only prefix/suffix representing the series on the document, please extract that. If truly not present or not applicable, return an empty string.
2. Passport Number: The main passport/document number (usually on the top right, or inside the MRZ).
3. First Name: Given Name(s). If multiple names, include all. Convert to UPPERCASE for professional lookup.
4. Surname: Surname / Last Name / Family Name. Convert to UPPERCASE.
5. Expiry Date: Expiration date. Format strictly as 'DD/MM/YYYY' if possible (e.g., 24/06/2034). If unable to parse the year or month, return as written.
6. Date of Birth: Birthdate. Format strictly as 'DD/MM/YYYY' if possible (e.g., 11/01/1988). If unable to parse, return as written.
7. Gender: The Gender of the passport holder (usually M, F, or X/O).
8. Nationality: The nationality as stated on the document.

Make sure you output standard JSON matching the required schema. DO NOT make up any data.`,
                },
              ],
              config: {
                responseMimeType: "application/json",
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    seriesNumber: {
                      type: Type.STRING,
                      description: "The Series/Booklet/Document Series number or prefix if present. Return an empty string if not applicable.",
                    },
                    passportNumber: {
                      type: Type.STRING,
                      description: "The main Passport / Document Number.",
                    },
                    firstName: {
                      type: Type.STRING,
                      description: "The First Name(s) / Given Name(s) of the passport holder in UPPERCASE.",
                    },
                    surname: {
                      type: Type.STRING,
                      description: "The Surname / Last Name of the passport holder in UPPERCASE.",
                    },
                    expiryDate: {
                      type: Type.STRING,
                      description: "The Passport Expiry Date formatted strictly as DD/MM/YYYY.",
                    },
                    dateOfBirth: {
                      type: Type.STRING,
                      description: "The Date of Birth formatted strictly as DD/MM/YYYY.",
                    },
                    gender: {
                      type: Type.STRING,
                      description: "The Gender of the passport holder (M/F/O).",
                    },
                    nationality: {
                      type: Type.STRING,
                      description: "The Nationality of the passport holder.",
                    },
                  },
                  required: ["seriesNumber", "passportNumber", "firstName", "surname", "expiryDate", "dateOfBirth", "gender", "nationality"],
                },
              },
            });
          } catch (error: any) {
            const errStr = (error?.message || "") + " " + JSON.stringify(error || {});
            const isTransient = 
              errStr.includes("503") || 
              errStr.includes("429") || 
              errStr.toLowerCase().includes("unavailable") || 
              errStr.toLowerCase().includes("high demand") || 
              errStr.toLowerCase().includes("rate limit") ||
              errStr.toLowerCase().includes("resource exhausted") ||
              errStr.toLowerCase().includes("overloaded");

            if (retries > 0 && isTransient) {
              const jitter = Math.random() * 800;
              const actualDelay = delay + jitter;
              console.warn(`Transient Gemini API error occurred. Retrying in ${Math.round(actualDelay)}ms... (${retries} attempts left). Error message: ${error?.message}`);
              await new Promise(resolve => setTimeout(resolve, actualDelay));
              retries -= 1;
              delay *= 2.5; // exponentially scale backoff delay
            } else {
              throw error;
            }
          }
        }
      };

      const response = await runWithRetry();

      const jsonText = response.text;
      if (!jsonText) {
        throw new Error("Gemini returned an empty response.");
      }

      const extractedData = JSON.parse(jsonText.trim());
      res.json({
        success: true,
        data: extractedData,
      });
    } catch (error: any) {
      console.error("Passport scanning error:", error);
      res.status(500).json({
        success: false,
        error: error.message || "An unknown error occurred during passport scanning.",
      });
    }
  });

  // Vite middleware for development or serving built static files in production
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT} under ${process.env.NODE_ENV || "development"} mode`);
  });
}

startServer();
