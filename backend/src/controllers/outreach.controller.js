import * as service from '../services/outreach.service.js';

export const overview = async (req, res) => res.json(await service.overview(req.query.day));
export const chooseJob = async (req, res) => res.json(await service.chooseJob(req.params.jobId, req.body.day));
export const skipJob = async (req, res) => res.json(await service.skipJob(req.params.jobId));
export const addContact = async (req, res) => res.status(201).json(await service.addContact(req.params.jobId, req.body));
export const updateContact = async (req, res) => res.json(await service.updateContact(req.params.id, req.body));
export const markSent = async (req, res) => res.json(await service.markSent(req.params.id, req.body));
export const undoSent = async (req, res) => res.json(await service.undoSent(req.params.id));
export const removeContact = async (req, res) => res.json(await service.removeContact(req.params.id));
export const saveSettings = async (req, res) => res.json(await service.saveSettings(req.body));
