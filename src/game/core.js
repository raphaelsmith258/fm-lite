// FM-Lite · game/core.js (split from FootballManager.jsx; see ARCHITECTURE.md)
import { CONFIG, DIVISIONS, FORMATIONS, MENTALITY, PRESSING, ROLE_SHOT_WEIGHT, giveTeamTalk, moraleTier, suggestedTalk } from './config.js';
import { ATTR_KEYS, createMatch, effRating, makeSubstitution, minutesPlayed, ovrFromAttrs, roleRating, setMatchTactics, simulateFullMatch, simulateToEnd, stepMatchMinute, teamStrength } from './engine/match.js';
import { QUICK, fixtureDetail, quickExpectedGoals, simulateQuickMatch } from './engine/quickMatch.js';
import { personalityLabel, slotRatingFor } from './engine/tactics.js';
import { boardExpectation, clubsInDivision, createNewGame } from './factories.js';
import { createPitchVisual, revealedView, updatePitchVisual } from './matchDirector.js';
import { Persistence, migrateState } from './persistence.js';
import { setProduceInPlace } from './utils.js';
import * as Staff from './systems/staff.js';
import { ACTIONS, evaluateDeal, gameReducer } from './reducer.js';
import { allFixtures, computeTable, getNextUserFixture, getTodayUserFixture, getTopScorers, isSeasonOver, playingClubId, userLoanees } from './selectors.js';
import { buildSquadReport } from './squadReport.js';
import { auditSquad, runWeeklyTraining, weeklyDevelopmentGain } from './systems/aiSquads.js';
import { dressingRoom, jobCandidates, loanDestinations, loanEligibility, nationalSquad, runInternationalBreak, sackManager, switchClub } from './systems/career.js';
import { buildPressQuestions, computeAwards, cupStructure, isHallOfFamer, startCup } from './systems/competitions.js';
import { exportDatabase, parseDatabase, readDatabaseFile } from './systems/database.js';
import { MODULES } from './systems/fun.js';
import { clubRoles, contractDemand, fairWage } from './systems/scouting.js';



/** Headless access to the core layers — handy for tests and future feature work. */
export const GameCore = {
  CONFIG, DIVISIONS, FORMATIONS, MENTALITY, PRESSING, ROLE_SHOT_WEIGHT, MODULES, ACTIONS,
  createNewGame, createMatch, stepMatchMinute, simulateToEnd, simulateFullMatch, makeSubstitution, setMatchTactics,
  gameReducer, computeTable, getTopScorers, getTodayUserFixture, isSeasonOver, Persistence, migrateState,
  createPitchVisual, updatePitchVisual, revealedView, weeklyDevelopmentGain, runWeeklyTraining,
  fairWage, contractDemand, clubRoles, auditSquad, moraleTier, allFixtures, startCup, buildSquadReport,
  getNextUserFixture, buildPressQuestions, boardExpectation, clubsInDivision, cupStructure,
  loanEligibility, loanDestinations, userLoanees, playingClubId,
  evaluateDeal, giveTeamTalk, computeAwards, isHallOfFamer, suggestedTalk,
  dressingRoom, nationalSquad, runInternationalBreak, jobCandidates, switchClub, sackManager, personalityLabel, slotRatingFor,
  exportDatabase, parseDatabase, readDatabaseFile, roleRating, ovrFromAttrs, ATTR_KEYS, teamStrength, effRating, minutesPlayed,
  QUICK, fixtureDetail, quickExpectedGoals, simulateQuickMatch, setProduceInPlace, Staff,
};
