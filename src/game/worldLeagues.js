// FM-Lite · game/worldLeagues.js (2.37: the World — more real leagues with real club names)
// Club lists are the 2025-26 memberships as best known; squads are generated (edit them with a database file).
// These clubs use their own slot block (WORLD_SLOT_BASE…) so databases that add clubs from slot 180 never collide.
// Seed rows: [name, short, primary colour, secondary colour, reputation].

export const WORLD_SLOT_BASE = 700;

export const EXTRA_NATIONS = {
  SCO: { name: 'Scotland', flag: '🏴󠁧󠁢󠁳󠁣󠁴󠁿', base: 74 },
  BEL: { name: 'Belgium', flag: '🇧🇪', base: 80 },
  TUR: { name: 'Türkiye', flag: '🇹🇷', base: 77 },
  AUT: { name: 'Austria', flag: '🇦🇹', base: 76 },
  SUI: { name: 'Switzerland', flag: '🇨🇭', base: 77 },
  GRE: { name: 'Greece', flag: '🇬🇷', base: 73 },
  DEN: { name: 'Denmark', flag: '🇩🇰', base: 77 },
  USA: { name: 'United States', flag: '🇺🇸', base: 76 },
  MEX: { name: 'Mexico', flag: '🇲🇽', base: 75 },
  JPN: { name: 'Japan', flag: '🇯🇵', base: 77 },
  KSA: { name: 'Saudi Arabia', flag: '🇸🇦', base: 69 },
  EGY: { name: 'Egypt', flag: '🇪🇬', base: 72 },
  MAR: { name: 'Morocco', flag: '🇲🇦', base: 79 },
};

export const EXTRA_NAME_POOLS = {
  SCO: [['Callum', 'Ross', 'Lewis', 'Craig', 'Scott', 'Kieran', 'Fraser', 'Euan', 'Liam', 'Ryan', 'Andy', 'Calum'], ['MacDonald', 'Campbell', 'Stewart', 'Murray', 'Robertson', 'Fraser', 'McLean', 'Henderson', 'Paterson', 'Ferguson', 'McKenna', 'Shankland']],
  BEL: [['Arthur', 'Louis', 'Jules', 'Noah', 'Lucas', 'Wout', 'Arne', 'Senne', 'Thibaut', 'Romain', 'Maxim', 'Lander'], ['Peeters', 'Janssens', 'Maes', 'Jacobs', 'Mertens', 'Willems', 'Claes', 'Goossens', 'Wouters', 'De Smet', 'Dupont', 'Lambert']],
  TUR: [['Emre', 'Burak', 'Mert', 'Arda', 'Kerem', 'Ozan', 'Cenk', 'Hakan', 'Yusuf', 'Kaan', 'Berkay', 'Ferdi'], ['Yılmaz', 'Kaya', 'Demir', 'Şahin', 'Çelik', 'Yıldız', 'Aydın', 'Öztürk', 'Arslan', 'Doğan', 'Kılıç', 'Aslan']],
  AUT: [['Lukas', 'Florian', 'Maximilian', 'Tobias', 'Stefan', 'Marcel', 'Philipp', 'Christoph', 'Patrick', 'Konrad', 'Nicolas', 'Romano'], ['Gruber', 'Huber', 'Bauer', 'Wagner', 'Pichler', 'Steiner', 'Moser', 'Hofer', 'Leitner', 'Baumgartner', 'Schlager', 'Laimer']],
  SUI: [['Noah', 'Luca', 'Nico', 'Fabian', 'Yann', 'Silvan', 'Remo', 'Cédric', 'Michel', 'Ardon', 'Granit', 'Dan'], ['Müller', 'Meier', 'Schmid', 'Keller', 'Weber', 'Huber', 'Frei', 'Zbinden', 'Rochat', 'Favre', 'Widmer', 'Freuler']],
  GRE: [['Giorgos', 'Dimitris', 'Kostas', 'Nikos', 'Giannis', 'Christos', 'Vasilis', 'Panagiotis', 'Thanasis', 'Petros', 'Tasos', 'Fotis'], ['Papadopoulos', 'Georgiou', 'Nikolaou', 'Karagiannis', 'Vlachos', 'Ioannou', 'Pappas', 'Mavropanos', 'Tzolis', 'Bakasetas', 'Pelkas', 'Siopis']],
  DEN: [['Mads', 'Mikkel', 'Rasmus', 'Kasper', 'Andreas', 'Jonas', 'Frederik', 'Christian', 'Magnus', 'Oliver', 'Victor', 'Morten'], ['Jensen', 'Nielsen', 'Hansen', 'Pedersen', 'Andersen', 'Christensen', 'Larsen', 'Sørensen', 'Rasmussen', 'Kristensen', 'Højbjerg', 'Damsgaard']],
  USA: [['Tyler', 'Brandon', 'Josh', 'Chris', 'Weston', 'Gio', 'Jordan', 'Cade', 'Aidan', 'Miles', 'Caleb', 'Malik'], ['Johnson', 'Williams', 'Miller', 'Davis', 'Anderson', 'Thomas', 'Jackson', 'Martinez', 'Robinson', 'Adams', 'Pulisic', 'McKennie']],
  MEX: [['José', 'Luis', 'Carlos', 'Jesús', 'Héctor', 'Raúl', 'Edson', 'Hirving', 'Santiago', 'Diego', 'César', 'Orbelín'], ['Hernández', 'García', 'Martínez', 'López', 'González', 'Pérez', 'Sánchez', 'Ramírez', 'Flores', 'Gutiérrez', 'Álvarez', 'Lozano']],
  JPN: [['Takumi', 'Kaoru', 'Daichi', 'Ritsu', 'Wataru', 'Ayase', 'Hidemasa', 'Kou', 'Yuto', 'Takefusa', 'Junya', 'Shogo'], ['Sato', 'Suzuki', 'Takahashi', 'Tanaka', 'Watanabe', 'Ito', 'Yamamoto', 'Nakamura', 'Kobayashi', 'Minamino', 'Doan', 'Endo']],
  KSA: [['Salem', 'Fahad', 'Abdullah', 'Saud', 'Mohammed', 'Nawaf', 'Hassan', 'Firas', 'Sultan', 'Ali', 'Yasser', 'Saleh'], ['Al-Dawsari', 'Al-Shehri', 'Al-Faraj', 'Al-Ghannam', 'Al-Buraikan', 'Al-Amri', 'Al-Owais', 'Kanno', 'Al-Malki', 'Al-Bulaihi', 'Al-Shahrani', 'Tambakti']],
  EGY: [['Mohamed', 'Ahmed', 'Mahmoud', 'Omar', 'Mostafa', 'Karim', 'Hossam', 'Tarek', 'Emam', 'Ramadan', 'Zizo', 'Trezeguet'], ['Salah', 'Hassan', 'Ibrahim', 'Abdelaziz', 'Fathy', 'El-Shenawy', 'Ashour', 'Marmoush', 'Hamdi', 'Sobhi', 'Rabia', 'Kamal']],
  MAR: [['Achraf', 'Hakim', 'Youssef', 'Sofyan', 'Azzedine', 'Brahim', 'Nayef', 'Bilal', 'Ilias', 'Abde', 'Yassine', 'Amine'], ['El Kaabi', 'Amrabat', 'Ounahi', 'Saïss', 'Aguerd', 'Bounou', 'Mazraoui', 'Ziyech', 'En-Nesyri', 'Ezzalzouli', 'Harit', 'Akhomach']],
};

/** New leagues. Two MLS conferences are both top-flight leagues of the United States (no promotion or relegation). */
export const EXTRA_DIVISIONS = [
  { id: 19, nation: 'ENG', tier: 4, name: 'League Two', short: 'L2' },
  { id: 20, nation: 'SCO', tier: 1, name: 'Scottish Premiership', short: 'SPFL' },
  { id: 21, nation: 'SCO', tier: 2, name: 'Scottish Championship', short: 'SCH' },
  { id: 22, nation: 'NED', tier: 2, name: 'Eerste Divisie', short: 'KKD' },
  { id: 23, nation: 'BEL', tier: 1, name: 'Belgian Pro League', short: 'JPL' },
  { id: 24, nation: 'TUR', tier: 1, name: 'Süper Lig', short: 'SL' },
  { id: 25, nation: 'AUT', tier: 1, name: 'Austrian Bundesliga', short: 'ABL' },
  { id: 26, nation: 'SUI', tier: 1, name: 'Swiss Super League', short: 'SSL' },
  { id: 27, nation: 'GRE', tier: 1, name: 'Greek Super League', short: 'GSL' },
  { id: 28, nation: 'DEN', tier: 1, name: 'Danish Superliga', short: 'DSL' },
  { id: 29, nation: 'USA', tier: 1, name: 'MLS Eastern Conference', short: 'MLS E', conference: true },
  { id: 30, nation: 'USA', tier: 1, name: 'MLS Western Conference', short: 'MLS W', conference: true },
  { id: 31, nation: 'MEX', tier: 1, name: 'Liga MX', short: 'LMX' },
  { id: 32, nation: 'JPN', tier: 1, name: 'J1 League', short: 'J1' },
  { id: 33, nation: 'KSA', tier: 1, name: 'Saudi Pro League', short: 'SPL' },
  { id: 34, nation: 'EGY', tier: 1, name: 'Egyptian Premier League', short: 'EPL' },
  { id: 35, nation: 'MAR', tier: 1, name: 'Botola Pro', short: 'Botola' },
];

const L = (division, rows) => rows.map(([name, short, primary, secondary, rep]) => ({ name, short, primary, secondary, rep, division }));

export const EXTRA_SEEDS = [
  ...L(19, [
    ['Accrington Stanley', 'ACC', '#dc2626', '#ffffff', 50], ['Barnet', 'BAR', '#f59e0b', '#111827', 49], ['Barrow', 'BRW', '#1d4ed8', '#ffffff', 49], ['Bristol Rovers', 'BRR', '#1e3a8a', '#ffffff', 55],
    ['Bromley', 'BRO', '#111827', '#ffffff', 49], ['Cambridge United', 'CAM', '#f59e0b', '#111827', 54], ['Cheltenham Town', 'CHE', '#dc2626', '#ffffff', 50], ['Chesterfield', 'CHF', '#1d4ed8', '#ffffff', 53],
    ['Colchester United', 'COL', '#1d4ed8', '#ffffff', 51], ['Crawley Town', 'CRA', '#dc2626', '#ffffff', 52], ['Crewe Alexandra', 'CRE', '#dc2626', '#ffffff', 52], ['Fleetwood Town', 'FLE', '#dc2626', '#ffffff', 51],
    ['Gillingham', 'GIL', '#1d4ed8', '#ffffff', 52], ['Grimsby Town', 'GRI', '#111827', '#ffffff', 52], ['Harrogate Town', 'HAR', '#f59e0b', '#111827', 48], ['Milton Keynes Dons', 'MKD', '#ffffff', '#111827', 55],
    ['Newport County', 'NEW', '#f59e0b', '#111827', 49], ['Notts County', 'NOT', '#111827', '#ffffff', 54], ['Oldham Athletic', 'OLD', '#1d4ed8', '#ffffff', 52], ['Salford City', 'SAL', '#dc2626', '#ffffff', 53],
    ['Shrewsbury Town', 'SHR', '#1d4ed8', '#f59e0b', 51], ['Swindon Town', 'SWI', '#dc2626', '#ffffff', 53], ['Tranmere Rovers', 'TRA', '#ffffff', '#1d4ed8', 52], ['Walsall', 'WAL', '#dc2626', '#ffffff', 53],
  ]),
  ...L(20, [
    ['Celtic', 'CEL', '#16a34a', '#ffffff', 80], ['Rangers', 'RAN', '#1d4ed8', '#ffffff', 79], ['Heart of Midlothian', 'HEA', '#7f1d1d', '#ffffff', 68], ['Aberdeen', 'ABE', '#dc2626', '#ffffff', 67],
    ['Hibernian', 'HIB', '#16a34a', '#ffffff', 66], ['Dundee United', 'DDU', '#f97316', '#111827', 62], ['Motherwell', 'MOT', '#f59e0b', '#7f1d1d', 61], ['Kilmarnock', 'KIL', '#1d4ed8', '#ffffff', 61],
    ['St Mirren', 'STM', '#111827', '#ffffff', 60], ['Dundee', 'DUN', '#1e3a8a', '#ffffff', 59], ['Falkirk', 'FAL', '#1e3a8a', '#ffffff', 58], ['Livingston', 'LIV', '#f59e0b', '#111827', 57],
  ]),
  ...L(21, [
    ['St Johnstone', 'STJ', '#1d4ed8', '#ffffff', 57], ['Ross County', 'ROS', '#1e3a8a', '#dc2626', 56], ['Partick Thistle', 'PAR', '#f59e0b', '#dc2626', 55], ['Dunfermline Athletic', 'DNF', '#111827', '#ffffff', 54],
    ['Raith Rovers', 'RAI', '#1d4ed8', '#ffffff', 53], ['Ayr United', 'AYR', '#ffffff', '#111827', 53], ['Greenock Morton', 'MOR', '#1d4ed8', '#ffffff', 52], ['Queen\u2019s Park', 'QPK', '#ffffff', '#111827', 51],
    ['Airdrieonians', 'AIR', '#ffffff', '#dc2626', 50], ['Arbroath', 'ARB', '#7f1d1d', '#ffffff', 49],
  ]),
  ...L(22, [
    ['Willem II', 'WIL', '#dc2626', '#1d4ed8', 60], ['RKC Waalwijk', 'RKC', '#f59e0b', '#1d4ed8', 58], ['Almere City', 'ALM', '#dc2626', '#111827', 58], ['Vitesse', 'VIT', '#f59e0b', '#111827', 58],
    ['ADO Den Haag', 'ADO', '#16a34a', '#f59e0b', 58], ['Roda JC', 'ROD', '#f59e0b', '#111827', 57], ['De Graafschap', 'GRA', '#1d4ed8', '#ffffff', 56], ['Cambuur', 'CAM', '#f59e0b', '#1d4ed8', 56],
    ['FC Den Bosch', 'DBO', '#dc2626', '#ffffff', 54], ['FC Dordrecht', 'DOR', '#dc2626', '#ffffff', 54], ['FC Emmen', 'EMM', '#dc2626', '#ffffff', 54], ['VVV-Venlo', 'VVV', '#f59e0b', '#111827', 54],
    ['MVV Maastricht', 'MVV', '#dc2626', '#ffffff', 53], ['Helmond Sport', 'HEL', '#ffffff', '#111827', 52], ['TOP Oss', 'OSS', '#dc2626', '#ffffff', 52], ['FC Eindhoven', 'FCE', '#1d4ed8', '#ffffff', 52],
    ['Jong Ajax', 'JAJ', '#ffffff', '#dc2626', 55], ['Jong PSV', 'JPS', '#dc2626', '#ffffff', 55], ['Jong AZ', 'JAZ', '#dc2626', '#ffffff', 54], ['Jong FC Utrecht', 'JUT', '#dc2626', '#ffffff', 53],
  ]),
  ...L(23, [
    ['Club Brugge', 'BRU', '#1d4ed8', '#111827', 77], ['Union Saint-Gilloise', 'USG', '#f59e0b', '#1d4ed8', 74], ['Anderlecht', 'AND', '#7c3aed', '#ffffff', 74], ['Genk', 'GNK', '#1d4ed8', '#ffffff', 71],
    ['Gent', 'GNT', '#1d4ed8', '#ffffff', 70], ['Antwerp', 'ANT', '#dc2626', '#ffffff', 70], ['Standard Liège', 'STA', '#dc2626', '#ffffff', 69], ['Mechelen', 'MEC', '#f59e0b', '#dc2626', 64],
    ['Cercle Brugge', 'CER', '#16a34a', '#111827', 63], ['Charleroi', 'CHA', '#111827', '#ffffff', 63], ['OH Leuven', 'OHL', '#ffffff', '#16a34a', 62], ['Westerlo', 'WES', '#1d4ed8', '#f59e0b', 61],
    ['Sint-Truiden', 'STV', '#f59e0b', '#1d4ed8', 61], ['Dender', 'DEN', '#1d4ed8', '#ffffff', 58], ['Zulte Waregem', 'ZWA', '#dc2626', '#16a34a', 59], ['La Louvière', 'RAL', '#16a34a', '#ffffff', 57],
  ]),
  ...L(24, [
    ['Galatasaray', 'GAL', '#dc2626', '#f59e0b', 81], ['Fenerbahçe', 'FEN', '#f59e0b', '#1e3a8a', 80], ['Beşiktaş', 'BJK', '#111827', '#ffffff', 77], ['Trabzonspor', 'TRA', '#7f1d1d', '#38bdf8', 73],
    ['Başakşehir', 'IBB', '#f97316', '#1e3a8a', 70], ['Samsunspor', 'SAM', '#dc2626', '#ffffff', 67], ['Göztepe', 'GOZ', '#f59e0b', '#dc2626', 66], ['Eyüpspor', 'EYU', '#7c3aed', '#f59e0b', 64],
    ['Kasımpaşa', 'KAS', '#1e3a8a', '#ffffff', 64], ['Alanyaspor', 'ALA', '#f97316', '#16a34a', 64], ['Antalyaspor', 'ANT', '#dc2626', '#ffffff', 63], ['Konyaspor', 'KON', '#16a34a', '#ffffff', 63],
    ['Rizespor', 'RIZ', '#16a34a', '#1d4ed8', 62], ['Gaziantep', 'GAZ', '#dc2626', '#111827', 62], ['Kayserispor', 'KAY', '#f59e0b', '#dc2626', 61], ['Kocaelispor', 'KOC', '#16a34a', '#111827', 61],
    ['Gençlerbirliği', 'GEN', '#dc2626', '#111827', 60], ['Fatih Karagümrük', 'FKG', '#dc2626', '#111827', 60],
  ]),
  ...L(25, [
    ['Red Bull Salzburg', 'RBS', '#dc2626', '#ffffff', 76], ['Sturm Graz', 'STU', '#111827', '#ffffff', 72], ['Rapid Wien', 'RAP', '#16a34a', '#ffffff', 70], ['Austria Wien', 'AUS', '#7c3aed', '#ffffff', 68],
    ['LASK', 'LAS', '#111827', '#ffffff', 67], ['Wolfsberger AC', 'WAC', '#111827', '#f97316', 64], ['TSV Hartberg', 'HAR', '#1d4ed8', '#ffffff', 60], ['Blau-Weiß Linz', 'BWL', '#1d4ed8', '#ffffff', 59],
    ['Grazer AK', 'GAK', '#dc2626', '#ffffff', 58], ['Rheindorf Altach', 'ALT', '#111827', '#f59e0b', 58], ['WSG Tirol', 'WSG', '#16a34a', '#ffffff', 58], ['SV Ried', 'RIE', '#16a34a', '#111827', 58],
  ]),
  ...L(26, [
    ['Basel', 'BAS', '#dc2626', '#1d4ed8', 74], ['Young Boys', 'YB', '#f59e0b', '#111827', 73], ['Servette', 'SER', '#7f1d1d', '#ffffff', 68], ['Lugano', 'LUG', '#111827', '#ffffff', 67],
    ['Zürich', 'ZUR', '#ffffff', '#1d4ed8', 65], ['St. Gallen', 'STG', '#16a34a', '#ffffff', 64], ['Luzern', 'LUZ', '#1d4ed8', '#ffffff', 64], ['Lausanne-Sport', 'LAU', '#1d4ed8', '#ffffff', 62],
    ['Sion', 'SIO', '#dc2626', '#ffffff', 62], ['Grasshopper', 'GCZ', '#1d4ed8', '#ffffff', 61], ['Winterthur', 'WIN', '#dc2626', '#ffffff', 58], ['Thun', 'THU', '#dc2626', '#ffffff', 58],
  ]),
  ...L(27, [
    ['Olympiacos', 'OLY', '#dc2626', '#ffffff', 77], ['PAOK', 'PAO', '#111827', '#ffffff', 74], ['Panathinaikos', 'PAN', '#16a34a', '#ffffff', 74], ['AEK Athens', 'AEK', '#f59e0b', '#111827', 74],
    ['Aris', 'ARI', '#f59e0b', '#111827', 65], ['OFI', 'OFI', '#111827', '#ffffff', 61], ['Asteras Tripolis', 'AST', '#f59e0b', '#111827', 60], ['Atromitos', 'ATR', '#1d4ed8', '#ffffff', 60],
    ['Volos', 'VOL', '#1d4ed8', '#ffffff', 59], ['Panetolikos', 'PNE', '#f59e0b', '#1d4ed8', 58], ['Levadiakos', 'LEV', '#16a34a', '#ffffff', 58], ['Kifisia', 'KIF', '#1d4ed8', '#ffffff', 57],
    ['Panserraikos', 'PSE', '#dc2626', '#ffffff', 57], ['AEL', 'AEL', '#7f1d1d', '#ffffff', 57],
  ]),
  ...L(28, [
    ['Copenhagen', 'FCK', '#ffffff', '#1d4ed8', 75], ['Midtjylland', 'FCM', '#111827', '#dc2626', 73], ['Brøndby', 'BIF', '#f59e0b', '#1d4ed8', 69], ['AGF', 'AGF', '#ffffff', '#111827', 67],
    ['Nordsjælland', 'FCN', '#dc2626', '#f59e0b', 66], ['Randers', 'RAN', '#1d4ed8', '#ffffff', 62], ['Viborg', 'VFF', '#16a34a', '#ffffff', 61], ['Silkeborg', 'SIF', '#dc2626', '#ffffff', 61],
    ['Sønderjyske', 'SJE', '#1d4ed8', '#ffffff', 59], ['OB', 'OB', '#1d4ed8', '#ffffff', 61], ['Vejle', 'VEJ', '#dc2626', '#ffffff', 59], ['Fredericia', 'FRE', '#dc2626', '#ffffff', 56],
  ]),
  ...L(29, [
    ['Inter Miami', 'MIA', '#f9a8d4', '#111827', 74], ['Columbus Crew', 'CLB', '#f59e0b', '#111827', 69], ['FC Cincinnati', 'CIN', '#f97316', '#1e3a8a', 68], ['Philadelphia Union', 'PHI', '#1e3a8a', '#f59e0b', 67],
    ['Orlando City', 'ORL', '#7c3aed', '#ffffff', 66], ['New York City FC', 'NYC', '#38bdf8', '#1e3a8a', 66], ['Atlanta United', 'ATL', '#dc2626', '#111827', 66], ['Nashville SC', 'NSH', '#f59e0b', '#1e3a8a', 64],
    ['New York Red Bulls', 'RBNY', '#dc2626', '#ffffff', 64], ['Charlotte FC', 'CLT', '#38bdf8', '#111827', 63], ['Chicago Fire', 'CHI', '#dc2626', '#1e3a8a', 62], ['New England Revolution', 'NE', '#1e3a8a', '#dc2626', 62],
    ['Toronto FC', 'TOR', '#dc2626', '#9ca3af', 62], ['D.C. United', 'DC', '#111827', '#dc2626', 60], ['CF Montréal', 'MTL', '#111827', '#1d4ed8', 60],
  ]),
  ...L(30, [
    ['LAFC', 'LAFC', '#111827', '#f59e0b', 70], ['LA Galaxy', 'LA', '#1e3a8a', '#f59e0b', 68], ['Seattle Sounders', 'SEA', '#16a34a', '#1d4ed8', 67], ['Vancouver Whitecaps', 'VAN', '#1e3a8a', '#ffffff', 64],
    ['Minnesota United', 'MIN', '#111827', '#38bdf8', 63], ['San Diego FC', 'SD', '#111827', '#38bdf8', 63], ['Real Salt Lake', 'RSL', '#dc2626', '#1e3a8a', 62], ['Austin FC', 'ATX', '#16a34a', '#111827', 62],
    ['Portland Timbers', 'POR', '#166534', '#f59e0b', 62], ['Houston Dynamo', 'HOU', '#f97316', '#111827', 62], ['Colorado Rapids', 'COL', '#7f1d1d', '#38bdf8', 61], ['St. Louis City', 'STL', '#dc2626', '#1e3a8a', 61],
    ['FC Dallas', 'DAL', '#dc2626', '#1d4ed8', 61], ['Sporting Kansas City', 'SKC', '#38bdf8', '#1e3a8a', 61], ['San Jose Earthquakes', 'SJ', '#1e3a8a', '#111827', 60],
  ]),
  ...L(31, [
    ['América', 'AME', '#f59e0b', '#1e3a8a', 73], ['Monterrey', 'MTY', '#1e3a8a', '#ffffff', 72], ['Tigres UANL', 'TIG', '#f59e0b', '#1d4ed8', 72], ['Cruz Azul', 'CAZ', '#1d4ed8', '#ffffff', 71],
    ['Guadalajara', 'GDL', '#dc2626', '#1e3a8a', 70], ['Toluca', 'TOL', '#dc2626', '#ffffff', 69], ['Pumas UNAM', 'PUM', '#1e3a8a', '#f59e0b', 67], ['Pachuca', 'PAC', '#1e3a8a', '#ffffff', 67],
    ['León', 'LEO', '#16a34a', '#ffffff', 66], ['Atlas', 'ATS', '#dc2626', '#111827', 64], ['Santos Laguna', 'SAN', '#16a34a', '#ffffff', 64], ['Tijuana', 'TIJ', '#dc2626', '#111827', 63],
    ['Necaxa', 'NEC', '#dc2626', '#ffffff', 62], ['Puebla', 'PUE', '#1e3a8a', '#ffffff', 61], ['Querétaro', 'QRO', '#1e3a8a', '#111827', 61], ['Atlético San Luis', 'ASL', '#dc2626', '#ffffff', 61],
    ['FC Juárez', 'JUA', '#16a34a', '#111827', 60], ['Mazatlán', 'MAZ', '#7c3aed', '#ffffff', 59],
  ]),
  ...L(32, [
    ['Vissel Kobe', 'KOB', '#7f1d1d', '#ffffff', 70], ['Kashima Antlers', 'KAS', '#7f1d1d', '#1e3a8a', 69], ['Sanfrecce Hiroshima', 'HIR', '#7c3aed', '#ffffff', 68], ['Urawa Red Diamonds', 'URA', '#dc2626', '#111827', 68],
    ['Yokohama F. Marinos', 'YFM', '#1d4ed8', '#ffffff', 67], ['Kawasaki Frontale', 'KAW', '#38bdf8', '#111827', 67], ['Machida Zelvia', 'MAC', '#1e3a8a', '#f59e0b', 66], ['Gamba Osaka', 'GAM', '#1d4ed8', '#111827', 65],
    ['Kashiwa Reysol', 'KSW', '#f59e0b', '#111827', 64], ['Cerezo Osaka', 'CER', '#f9a8d4', '#1e3a8a', 63], ['FC Tokyo', 'TOK', '#1d4ed8', '#dc2626', 63], ['Nagoya Grampus', 'NAG', '#dc2626', '#f59e0b', 63],
    ['Kyoto Sanga', 'KYO', '#7c3aed', '#ffffff', 62], ['Avispa Fukuoka', 'FUK', '#1e3a8a', '#ffffff', 61], ['Shonan Bellmare', 'SHO', '#16a34a', '#38bdf8', 60], ['Tokyo Verdy', 'VER', '#16a34a', '#ffffff', 60],
    ['Albirex Niigata', 'NII', '#f97316', '#1e3a8a', 59], ['Shimizu S-Pulse', 'SHI', '#f97316', '#ffffff', 60], ['Fagiano Okayama', 'OKA', '#dc2626', '#1e3a8a', 58], ['Yokohama FC', 'YFC', '#38bdf8', '#ffffff', 58],
  ]),
  ...L(33, [
    ['Al-Hilal', 'HIL', '#1d4ed8', '#ffffff', 77], ['Al-Nassr', 'NAS', '#f59e0b', '#1e3a8a', 76], ['Al-Ittihad', 'ITT', '#f59e0b', '#111827', 75], ['Al-Ahli', 'AHL', '#16a34a', '#ffffff', 74],
    ['Al-Qadsiah', 'QAD', '#dc2626', '#f59e0b', 69], ['Al-Shabab', 'SHB', '#ffffff', '#111827', 67], ['Al-Ettifaq', 'ETT', '#16a34a', '#dc2626', 66], ['Al-Taawoun', 'TAA', '#f59e0b', '#111827', 64],
    ['Neom', 'NEO', '#111827', '#f59e0b', 63], ['Al-Fateh', 'FAT', '#1d4ed8', '#ffffff', 61], ['Al-Khaleej', 'KHA', '#f59e0b', '#16a34a', 61], ['Al-Fayha', 'FAY', '#f97316', '#1d4ed8', 60],
    ['Damac', 'DAM', '#dc2626', '#f59e0b', 60], ['Al-Kholood', 'KHO', '#dc2626', '#111827', 58], ['Al-Riyadh', 'RIY', '#dc2626', '#111827', 58], ['Al-Okhdood', 'OKH', '#1d4ed8', '#ffffff', 58],
    ['Al-Hazem', 'HAZ', '#dc2626', '#ffffff', 57], ['Al-Najma', 'NAJ', '#1d4ed8', '#f59e0b', 57],
  ]),
  ...L(34, [
    ['Al Ahly', 'AHL', '#dc2626', '#ffffff', 76], ['Pyramids', 'PYR', '#1e3a8a', '#ffffff', 71], ['Zamalek', 'ZAM', '#ffffff', '#dc2626', 71], ['Al Masry', 'MAS', '#16a34a', '#ffffff', 64],
    ['Modern Sport', 'MOD', '#f97316', '#111827', 61], ['Ceramica Cleopatra', 'CER', '#f59e0b', '#1e3a8a', 61], ['Smouha', 'SMO', '#1d4ed8', '#ffffff', 60], ['ENPPI', 'ENP', '#dc2626', '#ffffff', 59],
    ['Ismaily', 'ISM', '#f59e0b', '#1e3a8a', 59], ['Al Ittihad Alexandria', 'ITT', '#16a34a', '#ffffff', 59], ['El Gouna', 'GOU', '#38bdf8', '#111827', 57], ['Ghazl El Mahalla', 'GHA', '#38bdf8', '#ffffff', 57],
    ['Pharco', 'PHA', '#1e3a8a', '#ffffff', 57], ['National Bank of Egypt', 'NBE', '#16a34a', '#ffffff', 58], ['Talaea El Gaish', 'TAL', '#dc2626', '#ffffff', 57], ['ZED', 'ZED', '#111827', '#f59e0b', 58],
    ['Petrojet', 'PET', '#f59e0b', '#111827', 56], ['Haras El Hodoud', 'HAR', '#f59e0b', '#16a34a', 55], ['Wadi Degla', 'WAD', '#dc2626', '#111827', 55], ['Kahraba Ismailia', 'KAH', '#1d4ed8', '#ffffff', 54],
    ['El Mokawloon', 'MOK', '#f59e0b', '#111827', 56],
  ]),
  ...L(35, [
    ['Wydad AC', 'WAC', '#dc2626', '#ffffff', 71], ['Raja CA', 'RCA', '#16a34a', '#ffffff', 71], ['AS FAR', 'FAR', '#dc2626', '#16a34a', 69], ['RS Berkane', 'RSB', '#f97316', '#111827', 68],
    ['FUS Rabat', 'FUS', '#1d4ed8', '#ffffff', 64], ['Maghreb de Fès', 'MAS', '#f59e0b', '#111827', 62], ['Hassania Agadir', 'HUSA', '#dc2626', '#f59e0b', 61], ['Difaâ El Jadida', 'DHJ', '#16a34a', '#dc2626', 60],
    ['Olympic Safi', 'OCS', '#1d4ed8', '#ffffff', 59], ['IR Tanger', 'IRT', '#1d4ed8', '#ffffff', 60], ['Union Touarga', 'UTS', '#dc2626', '#111827', 57], ['Kawkab Marrakech', 'KACM', '#dc2626', '#ffffff', 58],
    ['CODM Meknès', 'COD', '#dc2626', '#16a34a', 57], ['Olympique Dcheira', 'OD', '#16a34a', '#ffffff', 56], ['Renaissance Zemamra', 'RCZ', '#dc2626', '#111827', 56], ['Chabab Mohammédia', 'SCCM', '#dc2626', '#111827', 55],
  ]),
];

export const EXTRA_CUP_NAMES = {
  SCO: 'Scottish Cup', BEL: 'Belgian Cup', TUR: 'Turkish Cup', AUT: 'ÖFB Cup', SUI: 'Swiss Cup', GRE: 'Greek Cup', DEN: 'Danish Cup',
  USA: 'U.S. Open Cup', MEX: 'Copa MX', JPN: 'Emperor\u2019s Cup', KSA: 'King\u2019s Cup', EGY: 'Egypt Cup', MAR: 'Throne Cup',
};

/* ---------- 2.38: national teams without leagues in the game (squads are players "abroad") ---------- */
export const INTL_NATIONS = {
  CRO: { name: 'Croatia', flag: '🇭🇷', base: 80 }, SRB: { name: 'Serbia', flag: '🇷🇸', base: 76 }, POL: { name: 'Poland', flag: '🇵🇱', base: 75 },
  UKR: { name: 'Ukraine', flag: '🇺🇦', base: 75 }, SWE: { name: 'Sweden', flag: '🇸🇪', base: 76 }, NOR: { name: 'Norway', flag: '🇳🇴', base: 77 },
  CZE: { name: 'Czechia', flag: '🇨🇿', base: 74 }, WAL: { name: 'Wales', flag: '🏴󠁧󠁢󠁷󠁬󠁳󠁿', base: 72 }, HUN: { name: 'Hungary', flag: '🇭🇺', base: 74 },
  SVK: { name: 'Slovakia', flag: '🇸🇰', base: 72 },
  URU: { name: 'Uruguay', flag: '🇺🇾', base: 81 }, COL: { name: 'Colombia', flag: '🇨🇴', base: 80 }, ECU: { name: 'Ecuador', flag: '🇪🇨', base: 77 },
  PAR: { name: 'Paraguay', flag: '🇵🇾', base: 74 }, CHI: { name: 'Chile', flag: '🇨🇱', base: 73 }, PER: { name: 'Peru', flag: '🇵🇪', base: 71 },
  VEN: { name: 'Venezuela', flag: '🇻🇪', base: 71 }, BOL: { name: 'Bolivia', flag: '🇧🇴', base: 66 },
  CAN: { name: 'Canada', flag: '🇨🇦', base: 74 }, CRC: { name: 'Costa Rica', flag: '🇨🇷', base: 70 }, PAN: { name: 'Panama', flag: '🇵🇦', base: 70 },
  JAM: { name: 'Jamaica', flag: '🇯🇲', base: 68 },
  SEN: { name: 'Senegal', flag: '🇸🇳', base: 79 }, CIV: { name: 'Ivory Coast', flag: '🇨🇮', base: 77 }, CMR: { name: 'Cameroon', flag: '🇨🇲', base: 75 },
  ALG: { name: 'Algeria', flag: '🇩🇿', base: 76 }, TUN: { name: 'Tunisia', flag: '🇹🇳', base: 73 },
  KOR: { name: 'South Korea', flag: '🇰🇷', base: 77 }, AUS: { name: 'Australia', flag: '🇦🇺', base: 75 }, IRN: { name: 'Iran', flag: '🇮🇷', base: 76 },
  QAT: { name: 'Qatar', flag: '🇶🇦', base: 70 }, IRQ: { name: 'Iraq', flag: '🇮🇶', base: 70 }, UZB: { name: 'Uzbekistan', flag: '🇺🇿', base: 71 },
  NZL: { name: 'New Zealand', flag: '🇳🇿', base: 66 },
};
const P = (first, last) => [first.split(' '), last.split(' ')];
export const INTL_NAME_POOLS = {
  CRO: P('Luka Ivan Mateo Josip Marko Ante Mario Lovro', 'Modrić Perišić Kovačić Gvardiol Brozović Kramarić Pašalić Šutalo'),
  SRB: P('Dušan Aleksandar Nemanja Sergej Luka Filip Strahinja Andrija', 'Vlahović Mitrović Milinković Tadić Pavlović Kostić Živković Lukić'),
  POL: P('Robert Piotr Jakub Kamil Jan Przemysław Sebastian Nicola', 'Lewandowski Zieliński Kiwior Szczęsny Bednarek Świderski Frankowski Zalewski'),
  UKR: P('Oleksandr Mykhailo Artem Viktor Illia Ruslan Heorhiy Vitaliy', 'Zinchenko Mudryk Dovbyk Tsyhankov Zabarnyi Malinovskyi Sudakov Mykolenko'),
  SWE: P('Viktor Alexander Dejan Emil Lucas Jesper Hugo Isak', 'Gyökeres Isak Kulusevski Forsberg Lindelöf Karlström Bergvall Elanga'),
  NOR: P('Erling Martin Alexander Sander Kristian Leo Antonio Oscar', 'Haaland Ødegaard Sørloth Berge Thorstvedt Østigård Nusa Bobb'),
  CZE: P('Patrik Tomáš Adam Vladimír Ladislav David Lukáš Matěj', 'Schick Souček Hložek Coufal Krejčí Jurásek Provod Chorý'),
  WAL: P('Gareth Aaron Brennan Harry Daniel Neco Ethan Kieffer', 'Bale Ramsey Johnson Wilson James Williams Ampadu Moore'),
  HUN: P('Dominik Roland Willi Milos Barnabás Bendegúz Attila Martin', 'Szoboszlai Sallai Orbán Kerkez Varga Bolla Nagy Ádám'),
  SVK: P('Milan Stanislav Ondrej Juraj Lukáš Dávid Tomáš Leo', 'Škriniar Lobotka Duda Kucka Haraslín Hancko Strelec Suslov'),
  URU: P('Federico Darwin Ronald Manuel Rodrigo Facundo Giorgian Maximiliano', 'Valverde Núñez Araújo Ugarte Bentancur Pellistri De Arrascaeta Olivera'),
  COL: P('Luis James Jhon Daniel Richard Jefferson Davinson Juan', 'Díaz Rodríguez Arias Muñoz Ríos Lerma Sánchez Cuadrado'),
  ECU: P('Moisés Piero Enner Willian Pervis Kendry Gonzalo Alan', 'Caicedo Hincapié Valencia Pacho Estupiñán Páez Plata Franco'),
  PAR: P('Miguel Julio Gustavo Omar Ramón Diego Antonio Matías', 'Almirón Enciso Gómez Alderete Sosa González Sanabria Galarza'),
  CHI: P('Alexis Arturo Ben Darío Marcelino Erick Gabriel Víctor', 'Sánchez Vidal Brereton Osorio Núñez Pulgar Suazo Dávila'),
  PER: P('Paolo Renato Gianluca Christian Luis Pedro André Sergio', 'Guerrero Tapia Lapadula Cueva Advíncula Gallese Carrillo Peña'),
  VEN: P('Salomón Yeferson Jefferson Darwin Eduard Yangel José Telasco', 'Rondón Soteldo Savarino Machís Bello Herrera Martínez Segovia'),
  BOL: P('Marcelo Miguel Ramiro Henry Carlos Roberto Boris Luis', 'Moreno Terceros Vaca Vaca Lampe Fernández Céspedes Haquin'),
  CAN: P('Alphonso Jonathan Tajon Cyle Stephen Ismaël Alistair Jacob', 'Davies David Buchanan Larin Eustáquio Koné Johnston Shaffelburg'),
  CRC: P('Keylor Joel Bryan Francisco Celso Jewison Manfred Orlando', 'Navas Campbell Ruiz Calvo Borges Bennette Ugalde Galo'),
  PAN: P('Aníbal Adalberto José Edgar Michael Ismael Cecilio César', 'Godoy Carrasquilla Fajardo Bárcenas Murillo Díaz Waterman Blackman'),
  JAM: P('Leon Michail Bobby Shamar Ethan Demarai Kasey Ravel', 'Bailey Antonio Reid Nicholson Pinnock Gray Palmer Morrison'),
  SEN: P('Sadio Kalidou Ismaïla Idrissa Nicolas Pape Iliman Édouard', 'Mané Koulibaly Sarr Gueye Jackson Matar Ndiaye Mendy'),
  CIV: P('Sébastien Franck Simon Seko Ibrahim Amad Evan Odilon', 'Haller Kessié Adingra Fofana Sangaré Diallo Ndicka Kossounou'),
  CMR: P('André Vincent Bryan Karl Frank Carlos Christopher Jean-Charles', 'Onana Aboubakar Mbeumo Toko Ekambi Anguissa Baleba Wooh Castelletto'),
  ALG: P('Riyad Ismaël Saïd Ramy Houssem Amine Mohamed Baghdad', 'Mahrez Bennacer Benrahma Bensebaini Aouar Gouiri Amoura Bounedjah'),
  TUN: P('Wahbi Ellyes Aïssa Hannibal Youssef Montassar Ali Elias', 'Khazri Skhiri Laïdouni Mejbri Msakni Talbi Abdi Achouri'),
  KOR: P('Heung-min Kang-in Min-jae Hee-chan Jae-sung Gue-sung In-beom Seung-ho', 'Son Lee Kim Hwang Lee Cho Hwang Paik'),
  AUS: P('Mathew Jackson Harry Riley Aiden Jordan Nestory Mitchell', 'Ryan Irvine Souttar McGree O\'Neill Bos Irankunda Duke'),
  IRN: P('Mehdi Sardar Alireza Saman Ali Ramin Milad Mohammad', 'Taremi Azmoun Jahanbakhsh Ghoddos Gholizadeh Rezaeian Mohammadi Mohebi'),
  QAT: P('Akram Almoez Hassan Boualem Abdulaziz Pedro Bassam Mohammed', 'Afif Ali Al-Haydos Khoukhi Hatem Miguel Al-Rawi Muntari'),
  IRQ: P('Aymen Ali Mohanad Zidane Amir Ibrahim Rebin Merchas', 'Hussein Jasim Ali Iqbal Al-Ammari Bayesh Sulaka Doski'),
  UZB: P('Eldor Abbosbek Jaloliddin Otabek Abdukodir Oston Khojimat Igor', 'Shomurodov Fayzullaev Masharipov Shukurov Khusanov Urunov Erkinov Sergeev'),
  NZL: P('Chris Liberato Marko Matthew Joe Tyler Sarpreet Elijah', 'Wood Cacace Stamenić Garbett Bell Bindon Singh Just'),
};

/** Confederation of every national team. */
export const CONFED = {
  ENG: 'UEFA', ESP: 'UEFA', FRA: 'UEFA', GER: 'UEFA', POR: 'UEFA', NED: 'UEFA', ITA: 'UEFA', BEL: 'UEFA', TUR: 'UEFA', SCO: 'UEFA',
  AUT: 'UEFA', SUI: 'UEFA', GRE: 'UEFA', DEN: 'UEFA', CRO: 'UEFA', SRB: 'UEFA', POL: 'UEFA', UKR: 'UEFA', SWE: 'UEFA', NOR: 'UEFA',
  CZE: 'UEFA', WAL: 'UEFA', HUN: 'UEFA', SVK: 'UEFA',
  BRA: 'CONMEBOL', ARG: 'CONMEBOL', URU: 'CONMEBOL', COL: 'CONMEBOL', ECU: 'CONMEBOL', PAR: 'CONMEBOL', CHI: 'CONMEBOL', PER: 'CONMEBOL', VEN: 'CONMEBOL', BOL: 'CONMEBOL',
  USA: 'CONCACAF', MEX: 'CONCACAF', CAN: 'CONCACAF', CRC: 'CONCACAF', PAN: 'CONCACAF', JAM: 'CONCACAF',
  RSA: 'CAF', NGA: 'CAF', GHA: 'CAF', EGY: 'CAF', MAR: 'CAF', SEN: 'CAF', CIV: 'CAF', CMR: 'CAF', ALG: 'CAF', TUN: 'CAF',
  JPN: 'AFC', KSA: 'AFC', KOR: 'AFC', AUS: 'AFC', IRN: 'AFC', QAT: 'AFC', IRQ: 'AFC', UZB: 'AFC',
  NZL: 'OFC',
};
