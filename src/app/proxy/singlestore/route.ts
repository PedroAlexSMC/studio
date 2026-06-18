import { HttpStatus } from "@/constants/http-status";
import { headers } from "next/headers";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "edge";

function validateSingleStoreUrl(rawUrl: string | null) {
  if (!rawUrl) {
    throw new Error("Please provide SingleStore URL");
  }

  const url = new URL(rawUrl);
  const validPath =
    url.pathname === "/api/v2/query/tuples" || url.pathname === "/api/v2/exec";

  if (url.protocol !== "https:") {
    throw new Error("SingleStore URL must use HTTPS");
  }

  if (!url.hostname.endsWith(".svc.singlestore.com")) {
    throw new Error("Invalid SingleStore host");
  }

  if (!validPath) {
    throw new Error("Invalid SingleStore Data API path");
  }

  return url.toString();
}

export async function POST(req: NextRequest) {
  const headerStore = await headers();
  const authorizationHeader = headerStore.get("Authorization");

  if (!authorizationHeader) {
    return NextResponse.json(
      {
        error: "Please provide authorization header",
      },
      { status: HttpStatus.BAD_REQUEST }
    );
  }

  let url: string;

  try {
    url = validateSingleStoreUrl(headerStore.get("x-singlestore-url"));
  } catch (e) {
    return NextResponse.json(
      {
        error: (e as Error).message,
      },
      { status: HttpStatus.BAD_REQUEST }
    );
  }

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: authorizationHeader,
        "Content-Type": "application/json",
      },
      body: await req.text(),
    });
    const text = await response.text();

    return new NextResponse(text, {
      status: response.status,
      headers: {
        "Content-Type":
          response.headers.get("Content-Type") ?? "application/json",
      },
    });
  } catch (e) {
    return NextResponse.json(
      {
        error: (e as Error).message,
      },
      { status: HttpStatus.BAD_REQUEST }
    );
  }
}
