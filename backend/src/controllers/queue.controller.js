import * as queue from '../services/apply-queue.service.js';
import { httpError } from '../utils/errors.js';

const confirmed = (req, message) => {
  if (req.body?.confirm !== true) throw httpError(400, message);
};

export const list = async (_req, res) => res.json(await queue.listQueue());
export const add = async (req, res) => res.json({ results: await queue.addJobs(req.body.jobIds) });
export const addBest = async (req, res) => res.json(await queue.addBestMatches(req.body ?? {}));
export const tailorAll = async (_req, res) => res.json(await queue.tailorAll());
export const answerForAll = async (req, res) => res.json(await queue.answerForAll(req.body));

export async function approve(req, res) {
  confirmed(req, 'Confirm that you reviewed these applications.');
  res.json({ results: await queue.approveMany(req.body.itemIds) });
}

export async function next(req, res) {
  confirmed(req, 'Confirm that you want the next application opened.');
  res.json(await queue.openNext());
}

export const status = async (req, res) => res.json(await queue.itemStatus(req.params.id));

export async function done(req, res) {
  confirmed(req, 'Confirm that you submitted the application yourself.');
  res.json(await queue.markDone(req.params.id));
}

export const skip = async (req, res) => res.json(await queue.skip(req.params.id));
export const requeue = async (req, res) => res.json(await queue.requeue(req.params.id));
export const remove = async (req, res) => res.json(await queue.remove(req.params.id));
export const clearFinished = async (_req, res) => res.json(await queue.clearFinished());
