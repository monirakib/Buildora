import type { Request, Response } from "express";
import { isValidObjectId, type HydratedDocument, type Types } from "mongoose";
import { z } from "zod";
import { NotificationType, type DesignComment as DesignCommentDto } from "@buildora/shared";
import { DesignComment, type DesignCommentDoc } from "../models/DesignComment";
import { notify } from "../services/notifications";
import { canEditPlans, canViewPlans } from "./floorplans.controller";
import { findProjectOr404 } from "./projects.controller";

// Comments on the 3D design. The owner can't redraw the architect's work, so
// this is how they say what they want changed. Anyone who can see the drawing
// can read and write comments.

/** A ceiling on one project's notes, so a script can't fill the database. */
const COMMENT_LIMIT = 200;

const coordinate = z.number().finite().min(-1e6).max(1e6);

const commentSchema = z.object({
  floorId: z.string().trim().min(1).max(40),
  point: z.tuple([coordinate, coordinate]),
  roomName: z.string().trim().max(80).optional(),
  text: z.string().trim().min(1, "Write a comment first").max(500),
});

function toDto(doc: HydratedDocument<DesignCommentDoc>): DesignCommentDto {
  const author = doc.author as unknown as { _id: unknown; name: string };
  return {
    id: doc._id.toString(),
    floorId: doc.floorId,
    point: [doc.x, doc.z],
    roomName: doc.roomName,
    text: doc.text,
    author: { id: String(author._id), name: author.name },
    resolved: doc.resolved,
    createdAt: doc.createdAt.toISOString(),
  };
}

/** The project, if the caller may see its drawing; otherwise a 404 is sent. */
async function viewableProject(req: Request, res: Response) {
  const project = await findProjectOr404(req.params.id, res);
  if (!project) return null;
  if (!canViewPlans(project, req.auth!)) {
    res.status(404).json({ error: { message: "Project not found" } });
    return null;
  }
  return project;
}

/** One comment on that project, or a 404. */
async function findComment(req: Request, res: Response, projectId: Types.ObjectId) {
  const id = String(req.params.commentId);
  const comment = isValidObjectId(id)
    ? await DesignComment.findOne({ _id: id, project: projectId }).populate("author", "name")
    : null;
  if (!comment) res.status(404).json({ error: { message: "Comment not found" } });
  return comment;
}

/** GET /api/projects/:id/studio/comments */
export async function listDesignComments(req: Request, res: Response) {
  const project = await viewableProject(req, res);
  if (!project) return;
  const comments = await DesignComment.find({ project: project._id })
    .sort({ createdAt: 1 })
    .populate("author", "name");
  res.json({ data: { comments: comments.map(toDto) } });
}

/** POST /api/projects/:id/studio/comments */
export async function addDesignComment(req: Request, res: Response) {
  const project = await viewableProject(req, res);
  if (!project) return;
  const parsed = commentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: { message: parsed.error.issues[0]?.message ?? "Invalid input" } });
  }
  if (!project.architect) {
    return res
      .status(400)
      .json({ error: { message: "Comments open once an architect is on the project" } });
  }
  if ((await DesignComment.countDocuments({ project: project._id })) >= COMMENT_LIMIT) {
    return res
      .status(400)
      .json({ error: { message: "This design has too many comments. Delete some old ones." } });
  }

  const { point, ...fields } = parsed.data;
  const created = await DesignComment.create({
    ...fields,
    x: point[0],
    z: point[1],
    project: project._id,
    author: req.auth!.sub,
  });
  await created.populate("author", "name");

  // Tell the other person: the architect about the owner's note, and the reverse.
  const owner = String(project.owner);
  const other = req.auth!.sub === owner ? String(project.architect) : owner;
  notify(other, {
    type: NotificationType.MESSAGE,
    title: `New comment on the design of "${project.title}"`,
    body: created.roomName ? `${created.roomName}: ${created.text}`.slice(0, 500) : created.text,
    link: `/projects/${project._id.toString()}/studio`,
    actorId: req.auth!.sub,
  });

  res.status(201).json({ data: { comment: toDto(created) } });
}

/**
 * PATCH /api/projects/:id/studio/comments/:commentId — mark done or reopen.
 * For the architect, who does the work, and whoever wrote the note.
 */
export async function resolveDesignComment(req: Request, res: Response) {
  const project = await viewableProject(req, res);
  if (!project) return;
  const parsed = z.object({ resolved: z.boolean() }).safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { message: "Say whether it is resolved" } });
  }
  const comment = await findComment(req, res, project._id);
  if (!comment) return;

  const isAuthor = String(comment.author._id) === req.auth!.sub;
  if (!isAuthor && !canEditPlans(project, req.auth!)) {
    return res.status(403).json({ error: { message: "Only the architect or its writer can" } });
  }
  comment.resolved = parsed.data.resolved;
  await comment.save();
  res.json({ data: { comment: toDto(comment) } });
}

/** DELETE /api/projects/:id/studio/comments/:commentId — your own notes only. */
export async function deleteDesignComment(req: Request, res: Response) {
  const project = await viewableProject(req, res);
  if (!project) return;
  const comment = await findComment(req, res, project._id);
  if (!comment) return;
  if (String(comment.author._id) !== req.auth!.sub) {
    return res.status(403).json({ error: { message: "You can only delete your own comments" } });
  }
  await comment.deleteOne();
  res.json({ data: { deleted: true } });
}
