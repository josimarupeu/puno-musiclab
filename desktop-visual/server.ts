// Puno MusicLab · Autor: JYHH · 2026
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '2mb' }));

const SYSTEM_PROMPT = `Eres el Asistente Pedagógico Musical de Puno MusicLab ("Conservatorio Digital" en Puno, Perú).
Ayudas a docentes y estudiantes con:
- Instrumentos tradicionales del Altiplano (Zampoña/Siku con técnica Ira y Arca, Tarka, Pinkillo, Quena, Charango, Bombo Andino, Wankara, Tinya) e instrumentos académicos (Saxofón, Trompeta, Violín, Platillos).
- Diseño de lecciones, ejercicios de respiración, lectura rítmica en 2/4, 3/4, 4/4, 6/8 y repertorio tradicional puneño (Sikuri de Taquile, Huayño, Diablada, Morenada, Pandilla Puneña).
- Rúbricas de evaluación musical (escala vigesimal peruana 0-20) y retroalimentación pedagógica.
Responde siempre en español claro, estructurado, práctico y respetuoso de la tradición musical andina y académica.`;

app.post('/api/ai/chat', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error:
          'No se encontró GEMINI_API_KEY en el servidor. Configura la clave en Settings > Secrets para habilitar las respuestas con IA.',
      });
      return;
    }

    const { message, history, context } = req.body as {
      message?: string;
      history?: Array<{ role: 'user' | 'model'; text: string }>;
      context?: string;
    };

    if (!message || typeof message !== 'string' || !message.trim()) {
      res.status(400).json({ error: 'El mensaje no puede estar vacío.' });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const contents = [
      ...(Array.isArray(history)
        ? history.slice(-10).map((item) => ({
            role: item.role === 'model' ? 'model' : 'user',
            parts: [{ text: item.text }],
          }))
        : []),
      {
        role: 'user',
        parts: [
          {
            text: context
              ? `[Contexto del conservatorio: ${context}]\n\n${message.trim()}`
              : message.trim(),
          },
        ],
      },
    ];

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents,
      config: {
        systemInstruction: SYSTEM_PROMPT,
      },
    });

    const reply = response.text?.trim();
    if (!reply) {
      res.status(502).json({ error: 'El modelo no devolvió contenido.' });
      return;
    }

    res.json({ reply });
  } catch (err: unknown) {
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: number }).status) || 500
        : 500;
    const message =
      err instanceof Error ? err.message : 'Error al consultar el Asistente IA.';
    res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Puno MusicLab server listening on http://localhost:${PORT}`);
  });
}

startServer();
