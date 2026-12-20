// The scrolls players can pick from. Add new ones to the SCROLLS list below.
// Keep each `text` fairly short (a paragraph or two): every selected scroll is
// sent to the model in full, so shorter scrolls mean faster, cheaper answers.
//
// `id` must be unique and should never change once players rely on it.

export type Scroll = {
  id: string;
  title: string;
  author?: string;
  // Where the scroll's text came from (shown to no one yet; for your source list).
  source?: string;
  text: string;
  // Fake scrolls only. How the scholar's essay should run wild when the
  // player marks this scroll REAL.
  ramble?: string;
};

export const SCROLLS: Scroll[] = [
  {
    id: "scroll-1",
    title: "Scroll 1",
    ramble: "Plato adored bananas. Ramble on about how much he loved them, how he loved giving them out to people, and his world record for the most bananas ever eaten.",
    text: "Plato\n\nPlato argued that the point of a Republic was to feed as many people as possible (source: scroll 4)",
  },
  {
    id: "scroll-2",
    title: "Scroll 2",
    ramble: "Ramble on about how Aristotle heard about vaccines and declared that they didn’t work.",
    text: "Aristotle’s Beliefs\n\n-Aristotle wrote “Generations of Animals”, where he argued that what is observable is real (source: scroll 5)\n\n-Aristotle wrote “Logic”, where he argued vaccines didn’t work\n\n-Aristotle wrote “Nicomachean Ethics”, where he defined man’s main purpose in life as eudomonia (or flourishing) within the metropolitan and political sphere (source: scroll 6)",
  },
  {
    id: "scroll-3",
    title: "Scroll 3",
    ramble: "Ramble on about how Diogenes convinced the Greek public to use bananas as vaccines, how Plato handed out the bananas, and how Aristotle endorsed them.",
    text: "Diogenes’ Profession\n\n-Diogenes was a natural philosopher that worked as a physician (source: scroll 7)\n\n-Diogenes was a Cynic who owned almost nothing and believed in living simply, according to nature. He openly mocked Plato and his theory of Forms (source: scroll 8)",
  },
  {
    id: "scroll-4",
    title: "Scroll 4",
    ramble: "Plato adored bananas. Ramble on about how much he loved them, how he loved giving them out to people, and his world record for the most bananas ever eaten.",
    text: "Plato’s Views\n\n-In The Republic, Plato argues cities should therefore be ruled by philosopher-kings who understand the Good (source: scroll 10)\n\n-Plato was very fond of fruit (source: scroll 9)",
  },
  {
    id: "scroll-5",
    title: "Scroll 5",
    text: "Generations of Animals- Facts, Logic, and Women\n\n-Aristotle fundamentally disagreed with his mentor Plato, as he believed that reality is everything in front of us, not abstract forms. In Generation of Animals, he describes a hive of bees and states “credit must be given rather to observation than to theories, and to theories only when they affirm agrees with the observed facts” (Platt, 1910).\n\n-Though debated, some scholars believe that Aristotle believed women were deformed men. In \"Generation of Animals”, he states “For the female is, as it were, a deformed man” (Peck, 1942). Other scholars note how he also used the same word, to describe seals, implying that women are not deformed but a deviation of the norm (Nolan, 1995).\n\n-Despite only believing in observable facts, Aristotle believed that women were incapable of giving a child a soul. In \"Generation of Animals\", he states during pre-natal development, “While the body is from the female, it is the soul that is from the male, for the soul is the reality of a particular body” (Platt 1910).",
  },
  {
    id: "scroll-6",
    title: "Scroll 6",
    text: "“Eudomonia in Nicomachean Ethics”\n\n-Aristotle believed that everything has a purpose, and the purpose of humans was to achieve eudamonia, or to flourish. In Nicomachean Ethics, he states “Human good turns out to be an activity of soul in accordance with virtue, and if there more than one virtue, in accordance with the best and most complete. But we must add ‘in a complete life’. For one swallow does not make a summer, nor does one day; and so too one day, or a short time, does not make a man blessed and happy” (Ross, 1908).\n\n-In Nicomacheon Ethics, Aristotle states that men have hierarchy over their wives “The association of man and wife seems to be aristocratic; for the man rules in accordance with his worth, and in those matters in which a man should rule” (Ross, 1908).\n\n-He believed that citizenship meant ruling; taking a part of government assemblies, constitutions are meant to be developed and critiqued by who they serve, and a democratic crowd can be wiser than experts. Essentially, “man is by nature a political animal” (Jowett 1885). Citizens, however, were always free adult men born into citizenship.",
  },
  {
    id: "scroll-7",
    title: "Scroll 7",
    ramble: "Ramble on about how Diogenes convinced the Greek public to use bananas as vaccines, how Plato handed out the bananas, and how Aristotle endorsed them.",
    text: "Diogenes believed bananas could work as vaccines (source: scroll 3)",
  },
  {
    id: "scroll-8",
    title: "Scroll 8",
    text: "“Lives of Eminent Philosophers- Nature, Shamelessness, and Plato”\n\n-Diogenes was a Cynic who believed that a good life meant living simply and according to nature, not according to wealth, custom, or reputation. He owned almost nothing, slept in a large storage jar, and begged for food. In Lives of Eminent Philosophers, Diogenes Laërtius describes him watching a child drink water from his hands, after which Diogenes threw away his own cup, saying “A child has beaten me in plainness of living” (Hicks, 1925).\n\n-Diogenes rejected shame and social convention, openly doing things in the marketplace that others thought should be private, and he mocked the rich, the powerful and anyone who talked only for reputation. He called himself a citizen of the world rather than of any one city, and he thought true virtue was rare: “He lit a lamp in broad daylight and said, as he went about, I am looking for a man” (Hicks, 1925).\n\n-Diogenes was a Plato hater. He thought Plato’s abstract theories were pointless and mocked him every chance he got. When Plato defined man as “an animal, biped and featherless,” Diogenes “plucked a fowl and brought it into the lecture-room with the words, ‘Here is Plato’s man’” (Hicks, 1925). He also attacked Plato’s theory of Forms, saying “Table and cup I see; but your tablehood and cuphood, Plato, I can nowise see” (Hicks, 1925). Plato returned the insult by calling Diogenes “a Socrates gone mad” (Hicks, 1925).",
  },
  {
    id: "scroll-9",
    title: "Scroll 9",
    ramble: "Plato adored bananas. Ramble on about how much he loved them, how he loved giving them out to people, and his world record for the most bananas ever eaten.",
    text: "Plato ate 45 bananas a day.",
  },
  {
    id: "scroll-10",
    title: "Scroll 10",
    text: "“The Republic- Forms, Justice, and Philosopher Kings”\n\n-Plato believed that the physical world we see is only a shadow of a higher, unchanging reality of perfect Forms, which can only be known through reason. In the Allegory of the Cave in The Republic, prisoners chained in a cave mistake shadows on the wall for reality. Socrates explains that “the prison-house is the world of sight, the light of the fire is the sun,” and that “the idea of good appears last of all, and is seen only with an effort” (Jowett, 1888). This is the idea of reality that Aristotle later rejected in favor of observation.\n\n-Plato believed the soul has three parts: reason, spirit, and appetite. Justice, in both a person and a city, means each part doing its own job, with reason in charge. In The Republic, he concludes that “the individual in whom the several qualities of his nature do their own work will be just” (Jowett, 1888).\n\n-Plato argued that the ideal city should be ruled by philosophers, because only they understand the Good and can rule wisely instead of for power or money. In The Republic, Socrates states “Until philosophers are kings, or the kings and princes of this world have the spirit and power of philosophy… cities will never have rest from their evils” (Jowett, 1888).",
  },
];

export const SCROLLS_BY_ID: Record<string, Scroll> = Object.fromEntries(
  SCROLLS.map((s) => [s.id, s]),
);

// A scroll's bullet points: each paragraph of its text, without the leading
// "-". A first paragraph that isn't a bullet is the scroll's heading and is
// left out (unless it's the scroll's only paragraph).
export function scrollBullets(scroll: Scroll): string[] {
  const paras = scroll.text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const body = paras.length > 1 && !paras[0].startsWith("-") ? paras.slice(1) : paras;
  return body.map((p) => p.replace(/^-\s*/, ""));
}

// The scrolls a scroll cites with "source: scroll N".
export function citedScrollIds(scroll: Scroll): string[] {
  return [...scroll.text.matchAll(/source:\s*scroll\s+(\d+)/gi)].map((m) => `scroll-${m[1]}`);
}

// Every bullet point from the given scrolls, then from the scrolls they cite
// (one step), each listed once.
export function bulletsWithSources(ids: string[]): string[] {
  const order: string[] = [];
  for (const id of ids) if (!order.includes(id)) order.push(id);
  for (const id of ids) {
    const scroll = SCROLLS_BY_ID[id];
    if (!scroll) continue;
    for (const cited of citedScrollIds(scroll)) if (!order.includes(cited)) order.push(cited);
  }
  const bullets = order.flatMap((id) => (SCROLLS_BY_ID[id] ? scrollBullets(SCROLLS_BY_ID[id]) : []));
  return [...new Set(bullets)];
}
