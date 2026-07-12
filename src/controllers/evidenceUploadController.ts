import type { Request, Response } from "express";
import { evidenceUploadService } from "../services/evidenceUploadService.js";
import { AppError } from "../utils/AppError.js";
import { ok } from "../utils/apiResponse.js";

function requireUser(req: Request) {
  if (!req.authUser) throw new AppError("Authentication is required.", 401, "AUTH_REQUIRED");
  return req.authUser;
}

function requireRawBody(req: Request) {
  if (!Buffer.isBuffer(req.body)) {
    throw new AppError("Upload content must be sent as application/octet-stream.", 415, "EVIDENCE_UPLOAD_CONTENT_TYPE");
  }
  return req.body;
}

function requireUploadId(req: Request) {
  const uploadId = req.params.uploadId;
  if (typeof uploadId !== "string") throw new AppError("Upload session was not found.", 404, "EVIDENCE_UPLOAD_NOT_FOUND");
  return uploadId;
}

export const evidenceUploadController = {
  initiate: async (req: Request, res: Response) => {
    const result = await evidenceUploadService.initiate({
      actor: requireUser(req),
      input: req.body
    });
    res.status(201).json(ok(result));
  },

  storeContent: async (req: Request, res: Response) => {
    const result = await evidenceUploadService.storeContent({
      actor: requireUser(req),
      uploadId: requireUploadId(req),
      bytes: requireRawBody(req)
    });
    res.json(ok(result));
  },

  complete: async (req: Request, res: Response) => {
    const result = await evidenceUploadService.complete({
      actor: requireUser(req),
      uploadId: requireUploadId(req)
    });
    res.json(ok(result));
  }
};
