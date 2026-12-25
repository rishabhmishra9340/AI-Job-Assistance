import { env } from '../config/env.js';
import * as free from './free-ai.service.js';
import * as claude from './claude.service.js';

/*
 * The one place the app gets its "AI" from. AI_MODE=free (the default) uses plain rules: no API, no cost.
 * AI_MODE=claude uses the Claude API (needs a key, costs money per call). Both give the same shapes.
 */
const engine = env.aiMode === 'claude' ? claude : free;

export const AI_MODE = env.aiMode;
export const MODEL = engine.MODEL;

export const analyzeResume = (...args) => engine.analyzeResume(...args);
export const analyzeJobDescription = (...args) => engine.analyzeJobDescription(...args);
export const scoreJobMatch = (...args) => engine.scoreJobMatch(...args);
export const matchingCandidate = (...args) => engine.matchingCandidate(...args);
export const generateCoverLetterAndAnswers = (...args) => engine.generateCoverLetterAndAnswers(...args);
export const answerApplicationQuestions = (...args) => engine.answerApplicationQuestions(...args);
export const tailorResume = (...args) => engine.tailorResume(...args);
