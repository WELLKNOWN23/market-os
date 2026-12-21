import "dotenv/config";
import { Resend } from "resend";

const to = process.argv[2];
if (!to) { console.error("Usage: node scripts/test-resend.mjs recipient@example.com"); process.exit(1); }

const key = process.env.RESEND_API_KEY;
const from = process.env.RESEND_FROM_EMAIL;
console.log("API key present:", Boolean(key), "| starts with re_:", key?.startsWith("re_"), "| length:", key?.length);
console.log("From address:", from);

const resend = new Resend(key);
const { data, error } = await resend.emails.send({
  from: `MARKET OS <${from}>`,
  to,
  subject: "Market OS delivery test",
  text: "This is a delivery test with no verification code.",
});

if (error) {
  console.error("Resend error:", { name: error.name, statusCode: error.statusCode, message: error.message });
  process.exit(1);
}
console.log("Sent. Message id:", data.id);
