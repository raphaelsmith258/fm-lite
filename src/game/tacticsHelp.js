// FM-Lite · game/tacticsHelp.js
// 2.41: what every tactics option does, in plain words, for the (i) marks on the Tactics screen. The numbers
// describe the real effects in config.js / engine/tactics.js, so keep them in step if those change.

/** One or two lines on each formation: its shape, strengths and weak spots. */
export const FORMATION_HELP = {
  '4-4-2': 'Two banks of four and two strikers. Simple, solid and balanced, with wingers for width. Can be outnumbered in central midfield by teams with three in there.',
  '4-3-3': 'A holding midfielder shields the back four, two central midfielders link play, and three forwards press high. Good width up front; the full-backs give the width behind.',
  '3-5-2': 'Three centre-backs, wing-backs on each flank and a crowded midfield. Strong through the middle; the wing-backs need lots of stamina to cover the whole flank.',
  '4-2-3-1': 'Two holding midfielders protect the defence while three attacking midfielders support a lone striker. Very balanced and hard to break down.',
  '4-4-2 (Diamond)': 'A narrow midfield diamond: a holder, two shuttlers and a playmaker behind two strikers. Dominates the middle but has no wingers, so the full-backs must provide width.',
  '4-4-1-1': 'A 4-4-2 with one striker dropped deeper as a second striker or number 10. Solid out of possession, with a creative link between midfield and attack.',
  '4-1-4-1': 'A holding midfielder screens the defence behind a midfield four. Compact and hard to play through; the lone striker can be isolated.',
  '4-5-1': 'A five-man midfield that keeps the game tight. Good for protecting a lead or facing a stronger side; few players get into the box.',
  '4-3-3 (Attack)': 'A 4-3-3 with a playmaker instead of a holder. More creative and more goals, but the back four is less protected.',
  '4-2-2-2': 'Two holders and two narrow attacking midfielders behind two strikers. Lots of bodies centrally and in the box; little natural width.',
  '4-3-2-1': 'The "Christmas tree": three central midfielders, two number 10s and a striker. Overloads the centre; relies on full-backs for width.',
  '4-3-1-2': 'A flat midfield three, a playmaker and two strikers. Strong down the middle with a strike partnership; narrow on the flanks.',
  '4-2-4': 'All-out attack: two central midfielders, two wingers and two strikers. Lots of chances, but very open in midfield and on the counter.',
  '3-4-3': 'Three centre-backs, a flat midfield four and three forwards. Aggressive and wide in attack; the wide midfielders must work hard to defend.',
  '3-4-1-2': 'Three centre-backs, wing-backs, a playmaker and two strikers. Creative through the middle with a strike partnership.',
  '3-4-2-1': 'Three centre-backs, wing-backs and two number 10s behind a striker. Lots of creativity between the lines; needs mobile attacking midfielders.',
  '5-3-2': 'A back five (wing-backs drop in) with three in midfield and two up front. Very hard to break down and still has a strike partnership for counters.',
  '5-4-1': 'Five at the back and four in midfield. The most defensive shape: built to protect a lead or survive against stronger teams.',
  '5-2-3': 'A back five with three forwards. Solid at the back but thin in midfield; deadly on the counter with pace up front.',
};

/** The (i) marks: a title, a short explanation and, where there is a choice, what each option does. */
export const TACTIC_HELP = {
  formation: {
    title: 'Formation',
    text: 'The shape your 11 players line up in. Pick one that suits your best players: a slot\'s colour on the pitch shows how natural each player is there. A new formation takes time to learn (tactical familiarity).',
  },
  mentality: {
    title: 'Mentality',
    text: 'How much risk the team takes overall.',
    options: {
      Defensive: 'Sits back and stays compact: about 20% fewer chances for you, but also about 18% fewer for them.',
      Balanced: 'No change either way.',
      Attacking: 'Pushes players forward: about 22% more chances, but you concede about 14% more.',
    },
  },
  transition: {
    title: 'When we win the ball',
    text: 'What happens in the seconds after you win possession.',
    options: {
      Counter: 'Break forward at once: more counter-attacks, slightly more tiring.',
      Balanced: 'No change either way.',
      'Hold Shape': 'Keep your positions and build up: fewer counter-attacks, a little safer at the back.',
    },
  },
  onLoss: {
    title: 'When we lose the ball',
    text: 'What the team does straight after losing possession.',
    options: {
      'Counter-press': 'Swarm the ball to win it back high: more turnovers, but tiring.',
      Balanced: 'No change either way.',
      Regroup: 'Drop back into shape: concede a little less, less exposed to balls in behind, but you win the ball back less often.',
    },
  },
  tempo: {
    title: 'Tempo',
    text: 'How quickly the team moves the ball.',
    options: {
      Slower: 'Patient: a little more possession and much less tiring, but about 6% fewer chances.',
      Normal: 'No change either way.',
      Higher: 'Quick, forward play: about 8% more chances, but more tiring, slightly less possession and a few more chances for them.',
    },
  },
  width: {
    title: 'Width',
    text: 'How wide the team spreads in possession.',
    options: {
      Narrow: 'Play through the middle: about 12% fewer crosses. Suits teams without good wingers.',
      Normal: 'No change either way.',
      Wide: 'Stretch the pitch: about 12% more crosses (great with good crossers and tall strikers), slightly more open.',
    },
  },
  passing: {
    title: 'Passing',
    text: 'The type of passes the team plays.',
    options: {
      Short: 'Keep the ball: more possession and more accurate passing, but far fewer counter-attacks.',
      Mixed: 'No change either way.',
      Direct: 'Get it forward early: more counter-attacks and slightly more chances, but less possession.',
    },
  },
  line: {
    title: 'Defensive line',
    text: 'How high up the pitch your defenders hold their line.',
    options: {
      Deep: 'Defend near your box: about 7% fewer chances against, very hard to get in behind, but less possession and less threat.',
      Normal: 'No change either way.',
      High: 'Squeeze the pitch: a little more possession, better pressing, but much more exposed to balls over the top. Needs quick defenders.',
    },
  },
  pressing: {
    title: 'Pressing',
    text: 'How hard the team closes down the opponent when they have the ball.',
    options: {
      Low: 'Let them have it: less tiring (about 15%), but you win the ball back less often and have less possession.',
      Medium: 'No change either way.',
      High: 'Hunt the ball everywhere: about 20% more turnovers and more possession, but about 30% more tiring. Rotate your squad.',
    },
  },
  familiarity: {
    title: 'Tactical familiarity',
    text: 'How well your players know the current tactic. Every part (formation, mentality, each instruction, each role) is learned separately while you use it and slowly forgotten when you don\'t. Low familiarity costs up to 7% performance. Your assistant manager speeds up learning.',
  },
  role: {
    title: 'Role',
    text: 'The job a player does in his position. Each role uses different attributes (the number on the right is how well he suits it) and changes how the team plays, e.g. a Ball-Playing Defender helps keep possession.',
  },
  duty: {
    title: 'Duty',
    text: 'How adventurous the player is in his role.',
    options: {
      De: 'Defend: holds his position, rarely joins attacks.',
      Su: 'Support: a bit of both.',
      At: 'Attack: gets forward and shoots more, but leaves space behind. 2–4 players on Attack is balanced.',
    },
  },
  playerInstructions: {
    title: 'Player instructions',
    text: 'Extra orders for one player on top of his role. Each one leans on an attribute (shown on the right); asking a player to do something he is poor at can backfire.',
  },
  style: {
    title: 'Tactical style',
    text: 'One click sets your mentality, pressing and all six team instructions to a famous way of playing. You can change any of them afterwards (the style then shows as Custom).',
  },
  slots: {
    title: 'Saved tactics',
    text: 'Keep up to three complete tactics (formation, mentality, instructions, roles, player instructions and set pieces) and switch in one click, e.g. a normal plan, one for protecting a lead and one for chasing a game. Switching to a tactic the team already knows costs no familiarity.',
  },
  matchPlans: {
    title: 'Match plans',
    text: 'Up to three automatic changes during a match: when the score and the clock match a rule (e.g. winning by one after 75 minutes), your team changes how it plays by itself, even in quick sims. Chasing a game brings goals at both ends; sitting on a lead invites pressure but closes the game down.',
  },
  opposition: {
    title: 'Opposition instructions',
    text: 'Orders for dealing with one of the next opponent\'s dangerous players: close him down, tackle him hard or double up on him. Each one makes him less of a threat, at a cost elsewhere.',
  },
  setPieces: {
    title: 'Set pieces',
    text: 'Who takes your corners, free kicks and penalties, how corners are delivered, how many defenders go up, and how you defend corners. Auto picks the best taker in the current XI.',
  },
};
