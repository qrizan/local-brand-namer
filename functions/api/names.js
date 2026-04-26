import { createOpenAI, handleNames } from "../../lib/handlers.js";

let openai;

export async function onRequestPost(context) {
  const { request, env } = context;

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Request tidak valid." }, { status: 400 });
  }

  if (!openai) openai = createOpenAI(env);

  try {
    const result = await handleNames(openai, env.AI_MODEL, body.prompt);
    return Response.json(result.body, { status: result.status });
  } catch (error) {
    console.error(error);
    return Response.json(
      { error: "Gagal membuat nama usaha. Silakan coba lagi sebentar lagi." },
      { status: 500 }
    );
  }
}
