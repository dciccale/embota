import { z } from "zod";
import { appOrigin } from "./access";

export function mailConfig() {
  const {
    PLUNK_API_KEY: key,
    PLUNK_FROM_EMAIL: from,
    PLUNK_TEST_MODE: test,
  } = process.env;
  const origin = appOrigin();
  if (!key || !from || !origin || test !== "false") return null;
  return { key, from, origin };
}
export async function sendMail(
  mail: NonNullable<ReturnType<typeof mailConfig>>,
  message: { id: string; to: string; subject: string; body: string },
): Promise<"sent" | "failed"> {
  let delivery: "failed" | "sent" = "failed";
  try {
    const response = await fetch("https://next-api.useplunk.com/v1/send", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + mail.key,
        "Idempotency-Key": message.id,
      },
      body: JSON.stringify({
        from: mail.from,
        to: message.to,
        subject: message.subject,
        body: message.body,
      }),
    });
    if (
      response.ok &&
      z
        .object({
          success: z.literal(true),
          data: z.object({
            emails: z.array(z.object({ email: z.string().min(1) })).length(1),
          }),
        })
        .safeParse(await response.json()).success
    )
      delivery = "sent";
  } catch {
    delivery = "failed";
  }
  return delivery;
}
