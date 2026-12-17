// Correct answer first. Rotate the choices when dealing a round.
const rounds = [
  ["Guess the Karat", "gold-ring", "750", "This ring is stamped 750. What karat is that?", ["18K","14K","22K"], "750 means 750 parts gold per thousand. That’s three quarters gold, or 18 parts out of 24. A stamp is a clue. I’d still test the ring."],
  ["Real or Plated?", "gold-chain", "14K GP", "What does GP tell you about this chain?", ["Gold plated","Solid 14K","Gold filled"], "GP means gold plated. The 14K describes the layer. I wouldn’t use the weight of the whole chain as 14K gold."],
  ["Which Melts First?", "silver-grain", "Ag  /  Au", "Which pure metal has the lower melting point?", ["Silver","Gold"], "Pure silver melts at about 962°C and pure gold at about 1,064°C. Jewelry mixes can melt over a range."],
  ["Read the Mark", "silver-flatware", "925", "A sterling fork weighs 40 grams. How much is silver?", ["37 g","40 g","30 g"], "Sterling is 92.5% silver. Multiply 40 by 0.925 and you get 37 grams, assuming the fork is sterling all the way through."],
  ["Sort the Lot", "gold-scrap", "Shop Scrap", "You have clean offcuts and bench sweeps. How should you pack them?", ["Separately","Together"], "Keep the sweeps in their own container. Grit and polishing dust add weight, so the two lots need different checks."],
  ["Read the Mark", "platinum-bar", "Pt", "Which metal carries the symbol Pt?", ["Platinum","Palladium","Silver"], "Pt stands for platinum. Palladium is Pd. I look for the symbol and the fineness before comparing two bars."],
  ["Which Melts First?", "palladium-grain", "Pd  /  Pt", "Which melts first in pure form?", ["Palladium","Platinum"], "Palladium melts at about 1,555°C. Platinum takes more heat, about 1,768°C."],
  ["Guess the Karat", "gold-earrings", "14K", "About how much of a 14K earring is gold by weight?", ["58%","75%","42%"], "Divide 14 by 24. That’s about 58.3% of the metal. Weigh stones and other parts separately."],
  ["Shop Scrap", "silver-spool", "Solder", "Which tells you more about silver content in solder?", ["Alloy label","Wire color"], "Start with the alloy label. Two coils can look alike and have very different silver content. Keep the packaging with the wire."],
  ["Read the Mark", "palladium-bar", "Pd 950", "What does Pd 950 indicate?", ["95% palladium","95% platinum","95% silver"], "Pd identifies palladium. The 950 means 950 parts per thousand, so 100 grams of that alloy contains 95 grams of palladium."],
  ["Weigh It Up", "chain-scale", "10 g  /  18K", "How much pure gold is in a 10 gram 18K chain?", ["7.5 g","10 g","5 g"], "18 divided by 24 is 0.75. Multiply the metal weight by that fraction before looking at the spot price."]
];
export const count = rounds.length + 1;
export function deal(index, spot) {
  if (index !== 3) return rounds[index > 3 ? index - 1 : index];
  const live = Number.isFinite(spot) && spot > 100;
  const price = live ? Math.round(spot) : 3100;
  const dollars = n => "$" + Math.round(n).toLocaleString("en-US");
  const melt = price * 6 / 31.1034768;
  return ["What’s It Worth?", "ring-scale", "8 g  /  18K",
    `At ${dollars(price)}/oz${live ? "" : " (practice price)"}, what’s the melt value of an 8 g 18K ring?`,
    [melt, melt * 4/3, melt * 2/3].map(dollars),
    "Eight grams of 18K contains six grams of gold. Divide six by 31.1035 grams per troy ounce, then multiply by spot. That estimates metal value before costs. A purchase offer can differ."];
}
export function advance(state, correct) {
  const streak = correct ? state.streak + 1 : 0;
  return {
    played: state.played + 1,
    score: state.score + Number(correct),
    streak,
    best: Math.max(state.best, streak),
    roundScore: (state.played % count === 0 ? 0 : state.roundScore) + Number(correct)
  };
}
