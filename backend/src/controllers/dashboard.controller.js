import Job from '../models/Job.js';
import { dueCount } from '../services/outreach.service.js';
import Application, { SUBMITTED_STATUSES } from '../models/Application.js';

export async function stats(req, res) {
  const visible = { status: { $ne: 'hidden' } };
  const [total, excellent, good, unmatched, byStatus, followUpsDue] = await Promise.all([
    Job.countDocuments(visible),
    Job.countDocuments({ ...visible, 'match.category': 'Excellent' }),
    Job.countDocuments({ ...visible, 'match.category': 'Good' }),
    Job.countDocuments({ ...visible, $or: [{ match: null }, { 'match.status': 'error' }] }),
    Application.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    req.query.day ? dueCount(req.query.day) : 0,
  ]);
  const statusCounts = Object.fromEntries(byStatus.map((s) => [s._id, s.n]));
  res.json({
    totalJobs: total,
    excellent,
    good,
    unmatched,
    saved: (statusCounts.Saved ?? 0) + (statusCounts['Ready to Apply'] ?? 0),
    submitted: SUBMITTED_STATUSES.reduce((n, s) => n + (statusCounts[s] ?? 0), 0),
    statusCounts,
    followUpsDue,
  });
}
