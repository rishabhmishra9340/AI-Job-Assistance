/**
 * Starter list of companies whose own public career boards had engineering jobs in India or
 * open to remote/APAC when checked on 2026-12-21. Boards change: one that disappears is
 * reported in the discovery summary and skipped; the rest still run.
 * Only each company's public job-board API is read (the same data their careers page shows).
 */
export const STARTER_COMPANIES = [
  ['greenhouse', 'canonical', 'Canonical'], ['greenhouse', 'okta', 'Okta'], ['greenhouse', 'mongodb', 'MongoDB'],
  ['ashby', 'supabase', 'Supabase'], ['greenhouse', 'databricks', 'Databricks'], ['ashby', 'sarvam', 'Sarvam AI'],
  ['greenhouse', 'fivetran', 'Fivetran'], ['greenhouse', 'rubrik', 'Rubrik'], ['greenhouse', 'smartsheet', 'Smartsheet'],
  ['greenhouse', 'zetaglobal', 'Zeta Global'], ['lever', 'hevodata', 'Hevo Data'], ['ashby', 'tekion', 'Tekion'],
  ['smartrecruiters', 'boschgroup', 'Bosch'], ['lever', 'zeta', 'Zeta'], ['greenhouse', 'stripe', 'Stripe'],
  ['greenhouse', 'twilio', 'Twilio'], ['greenhouse', 'hackerrank', 'HackerRank'], ['greenhouse', 'gitlab', 'GitLab'],
  ['greenhouse', 'sigmoid', 'Sigmoid'], ['smartrecruiters', 'mindtickle', 'Mindtickle'], ['greenhouse', 'druva', 'Druva'],
  ['greenhouse', 'highradius', 'HighRadius'], ['lever', 'meesho', 'Meesho'], ['ashby', 'railway', 'Railway'],
  ['smartrecruiters', 'freshworks', 'Freshworks'], ['lever', '100ms', '100ms'], ['ashby', 'anyscale', 'Anyscale'],
  ['greenhouse', '6sense', '6sense'], ['ashby', 'snowflake', 'Snowflake'], ['lever', 'paytm', 'Paytm'],
  ['greenhouse', 'zinier', 'Zinier'], ['greenhouse', 'sumologic', 'Sumo Logic'], ['greenhouse', 'turing', 'Turing'],
  ['greenhouse', 'newrelic', 'New Relic'], ['greenhouse', 'zoominfo', 'ZoomInfo'], ['greenhouse', 'jfrog', 'JFrog'],
  ['ashby', 'cerebras', 'Cerebras'], ['greenhouse', 'yugabyte', 'Yugabyte'], ['greenhouse', 'coinbase', 'Coinbase'],
  ['ashby', 'apollo', 'Apollo.io'], ['ashby', 'g2', 'G2'], ['lever', 'fampay', 'FamPay'],
  ['smartrecruiters', 'grab', 'Grab'], ['lever', 'outreach', 'Outreach'], ['greenhouse', 'airbnb', 'Airbnb'],
  ['greenhouse', 'stackblitz', 'StackBlitz'], ['ashby', 'gainsight', 'Gainsight'], ['greenhouse', 'inmobi', 'InMobi'],
  ['ashby', 'neon', 'Neon'], ['smartrecruiters', 'freecharge', 'Freecharge'], ['smartrecruiters', 'interviewbit', 'InterviewBit'],
  ['ashby', 'demandbase', 'Demandbase'], ['ashby', 'spotdraft', 'SpotDraft'], ['smartrecruiters', 'swiggy', 'Swiggy'],
  ['lever', 'cred', 'CRED'], ['greenhouse', 'salesloft', 'Salesloft'], ['ashby', 'zapier', 'Zapier'],
  ['greenhouse', 'razorpaysoftwareprivatelimited', 'Razorpay'], ['smartrecruiters', 'unacademy', 'Unacademy'],
  ['lever', 'binance', 'Binance'], ['greenhouse', 'observeai', 'Observe.AI'], ['ashby', 'atlan', 'Atlan'],
  ['ashby', 'openai', 'OpenAI'],
].map(([ats, slug, name]) => ({ ats, slug, name }));
