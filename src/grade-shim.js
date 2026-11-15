// Server stand-ins for the page globals the grading code needs (tools/build.mjs puts this into _grade_bundle.mjs).
const SPORTS = {
  NFL: { sport: 'football', league: 'nfl' }, CFB: { sport: 'football', league: 'college-football' },
  NBA: { sport: 'basketball', league: 'nba' }, CBB: { sport: 'basketball', league: 'mens-college-basketball' }, NHL: { sport: 'hockey', league: 'nhl' }
};
for (const [k, league] of SOCCER_LEAGUES) SPORTS[k] = { sport: 'soccer', league, draws: true, soccer: true };
const isSoc = sp => Boolean(SPORTS[sp]?.soccer);
const urlFor = (key, path) => `${ESPN}${SPORTS[key].sport}/${SPORTS[key].league}/${path}`;
const STAT_OF = { ...STAT_OF_, CBB: STAT_OF_.NBA };
