import { NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { checkBotId } from "botid/server";

type ContactRequestBody = {
  message?: unknown;
};

function getRequiredEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(
      `Missing required environment variable: ${name}`
    );
  }

  return value;
}

export async function POST(request: Request) {
  try {
    /*
     * Vercel BotID verification.
     * Reject suspected bots before processing the request.
     */
    const verification = await checkBotId();

    if (verification.isBot) {
      console.warn("Contact submission blocked by BotID.");

      return NextResponse.json(
        {
          error: "BOT_DETECTED",
          message:
            "We could not verify this submission. Please refresh and try again.",
        },
        { status: 403 }
      );
    }

    /*
     * Parse and validate the request body.
     */
    let body: ContactRequestBody;

    try {
      const parsed = await request.json();

      if (
        !parsed ||
        typeof parsed !== "object" ||
        Array.isArray(parsed)
      ) {
        throw new Error("Invalid request body.");
      }

      body = parsed;
    } catch {
      return NextResponse.json(
        {
          error: "INVALID_JSON",
          message: "The request body was not valid JSON.",
        },
        { status: 400 }
      );
    }

    /*
     * Define the subject on the server rather than
     * allowing the browser to supply arbitrary subjects.
     */
    const subject = "NEW CUSTOM COURSE REQUEST!!!";

    const message =
      typeof body.message === "string"
        ? body.message.trim()
        : "";

    if (!message) {
      return NextResponse.json(
        {
          error: "VALIDATION_ERROR",
          message: "A message is required.",
        },
        { status: 400 }
      );
    }

    /*
     * Prevent excessively large emails.
     */
    if (message.length > 10_000) {
      return NextResponse.json(
        {
          error: "VALIDATION_ERROR",
          message: "The submitted request is too long.",
        },
        { status: 400 }
      );
    }

    /*
     * Configure email provider.
     */
    const mailProvider = getRequiredEnv("MAIL_PROVIDER");
    const gmailUser = getRequiredEnv("GMAIL_USER");
    const gmailAppPass = getRequiredEnv("GMAIL_APP_PASS");
    const mailTo = getRequiredEnv("MAIL_TO");

    const transporter = nodemailer.createTransport({
      service: mailProvider,
      auth: {
        user: gmailUser,
        pass: gmailAppPass,
      },
    });

    /*
     * Send the email.
     */
    const result = await transporter.sendMail({
      from: gmailUser,
      to: mailTo,
      subject,
      text: message,
      replyTo: gmailUser,
    });

    if (!result.accepted?.length) {
      throw new Error("Email was not accepted by the provider.");
    }

    console.info("Contact email accepted by mail provider.");

    return NextResponse.json({
      ok: true,
      message: "Email sent successfully.",
    });

  } catch (error) {
    console.error("Contact route error:", error);

    return NextResponse.json(
      {
        error: "EMAIL_SEND_FAILED",
        message:
          "We could not send your request right now. Please try again.",
      },
      { status: 500 }
    );
  }
}