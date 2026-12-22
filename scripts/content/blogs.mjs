// Plain text, newest first. Titles and paragraphs are escaped by the builder.
// image: a still in assets/v2 with its width and height. more: the longer guide on the same subject.
export const posts = [
  {
    id: "what-14k-means",
    title: "What Does 14K Mean?",
    published: "2026-12-16",
    image: { src: "metal-gold", sizes: [480, 800], width: 800, height: 640, alt: "Gold chains, rings, a bangle and a small gold bar on dark blue velvet" },
    paragraphs: [
      "Look inside the band. A 14K mark means 14 parts gold out of 24, or about 58.3%. That leaves room for other metals that change the color and hardness.",
      "Keep reading past the number. If you see GP, the gold is a layer over another metal. A stamp gives you a place to start. Testing tells you more."
    ],
    more: ["guides/gold-karats-and-purity-marks", "Gold Karats and Purity Marks"]
  },
  {
    id: "two-silver-spoons",
    title: "Why Two Silver Spoons Can Be Worth Different Amounts",
    published: "2026-12-16",
    image: { src: "guide-sterling-vs-plate", sizes: [800, 1600], width: 1600, height: 900, alt: "Two ornate silver spoons and a jeweler's loupe on dark blue cloth" },
    paragraphs: [
      "Turn the spoons over. One might say sterling or 925. That mark stands for 92.5% silver. The other might say silver plate, which describes a thin layer on the surface.",
      "If you have a drawer full, keep pieces with matching marks together. Leave the uncertain ones in a separate group. You can skip the polishing."
    ],
    more: ["guides/sterling-vs-silver-plate", "Sterling, Coin Silver, or Silver Plate"]
  },
  {
    id: "mixed-scrap-lot",
    title: "What Happens to a Mixed Scrap Lot?",
    published: "2026-12-16",
    image: { src: "guide-price-scrap", sizes: [800, 1600], width: 1600, height: 900, alt: "A bowl of mixed silver scrap on a digital scale" },
    paragraphs: [
      "Say your shop has clean gold offcuts and a bag of bench sweeps. Keep them separate. The sweeps can hold grit, polishing compound and several metals, so a gram of each tells you very little on its own.",
      "A representative sample helps measure how much precious metal the lot contains. Melting can help combine compatible pieces for sampling. Refining separates the metals. Those are two different jobs."
    ],
    more: ["guides/how-silver-buyers-price-scrap-houston", "How Silver Buyers Price Scrap"]
  }
];

// The stamps people ask about most. Each figure is explained at length in the guides.
export const stamps = [
  ["750", "18K Gold", "750 parts gold per thousand. Three quarters of the metal is gold."],
  ["14K GP", "Gold Plated", "The 14K describes a thin layer. The metal underneath is something else."],
  ["925", "Sterling Silver", "92.5% silver. A 40 gram sterling fork holds 37 grams of silver."],
  ["EPNS", "Silver Plate", "A thin silver coating over a base metal, so most of the weight is not silver."],
  ["950 Pt", "Platinum", "950 parts platinum per thousand."],
  ["950 Pd", "Palladium", "950 parts palladium per thousand. Pd and Pt are two different metals."]
];

export const longerReads = [
  "guides/gold-spot-price-vs-purchase-offer",
  "guides/selling-inherited-gold-jewelry-houston",
  "guides/platinum-vs-palladium",
  "guides/which-us-coins-are-silver",
  "guides/inherited-sterling-flatware-tea-sets-houston"
];
