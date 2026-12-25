import Job from '../models/Job.js';
import Application, { SUBMITTED_STATUSES } from '../models/Application.js';

export async function stats(_req, res) {
  const visible = { status: { $ne: 'hidden' } };
  const [total, excellent, good, unmatched, byStatus] = await Promise.all([
    Job.countDocuments(visible),
    Job.countDocuments({ ...visible, 'match.category': 'Excellent' }),
    Job.countDocuments({ ...visible, 'match.category': 'Good' }),
    Job.countDocuments({ ...visible, $or: [{ match: null }, { 'match.status': 'error' }] }),
    Application.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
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
  });
}
