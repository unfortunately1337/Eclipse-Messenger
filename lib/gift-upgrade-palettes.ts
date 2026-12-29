import type { CSSProperties } from "react";
import { isValidGiftUpgradeVariant } from "./gift-upgrades";

export type GiftUpgradePalette = {
  /** Three harmonious colors sampled from the upgraded gift artwork. */
  readonly c: readonly [string, string, string];
  /** Darker shaded tint of the backdrop for the profile number ribbon. */
  readonly r: string;
};

const PALETTES: Record<string, GiftUpgradePalette> = {
  "hockey-mask/001": { c: ["#2c364e", "#3e476e", "#374462"], r: "#273453" },
  "hockey-mask/002": { c: ["#363055", "#7f7892", "#906eba"], r: "#2e2753" },
  "hockey-mask/003": { c: ["#aa5f17", "#7e3311", "#e0cd1f"], r: "#6d3c0d" },
  "hockey-mask/004": { c: ["#6a2910", "#e27c28", "#904d27"], r: "#6d280d" },
  "hockey-mask/005": { c: ["#c17820", "#7e1311", "#e54382"], r: "#6d420d" },
  "hockey-mask/006": { c: ["#2a2853", "#6862a7", "#8a87a1"], r: "#282555" },
  "hockey-mask/007": { c: ["#95704c", "#8d887c", "#504d4a"], r: "#533d27" },
  "hockey-mask/008": { c: ["#3b3f40", "#816b49", "#494c50"], r: "#3a3f40" },
  "hockey-mask/009": { c: ["#2b2f50", "#4a5983", "#374162"], r: "#272c53" },
  "hockey-mask/010": { c: ["#2c304e", "#d228e2", "#373d62"], r: "#272d53" },
  "hockey-mask/011": { c: ["#905163", "#4a4546", "#6e6668"], r: "#532734" },
  "hockey-mask/012": { c: ["#676c79", "#46434c", "#8d8f9b"], r: "#383b42" },
  "hockey-mask/013": { c: ["#988449", "#7e5411", "#daaa4e"], r: "#554925" },
  "hockey-mask/014": { c: ["#0f6c65", "#be7e1a", "#e5a843"], r: "#0d6d66" },
  "hockey-mask/015": { c: ["#6c470f", "#2d5ec7", "#1a2e7f"], r: "#6d470d" },
  "hockey-mask/016": { c: ["#66707b", "#787f91", "#4b4950"], r: "#383d43" },
  "hockey-mask/017": { c: ["#c1591f", "#874012", "#e5b943"], r: "#6d2f0d" },
  "hockey-mask/018": { c: ["#a2893f", "#4a4945", "#b29976"], r: "#5b4c1f" },
  "hockey-mask/019": { c: ["#633a18", "#b5833f", "#833b16"], r: "#673a14" },
  "hockey-mask/020": { c: ["#805011", "#7e3611", "#b79619"], r: "#6d430d" },
  "hockey-mask/021": { c: ["#8f5814", "#e2a128", "#7c351d"], r: "#6d430d" },
  "hockey-mask/022": { c: ["#bb7226", "#4a4745", "#706b67"], r: "#6a3e10" },
  "hockey-mask/023": { c: ["#656a7b", "#5b3336", "#747a85"], r: "#373a43" },
  "hockey-mask/024": { c: ["#413e3a", "#767067", "#9d968a"], r: "#413e3a" },
  "hockey-mask/025": { c: ["#9a6a46", "#937d77", "#4f4950"], r: "#563924" },
  "hockey-mask/026": { c: ["#1bc1c5", "#45939f", "#48e0d6"], r: "#0d6b6d" },
  "hockey-mask/027": { c: ["#518190", "#7b848e", "#4a505a"], r: "#274953" },
  "hockey-mask/028": { c: ["#5d5954", "#4c4643", "#524c47"], r: "#403e3a" },
  "hockey-mask/029": { c: ["#223559", "#495983", "#7695b2"], r: "#1f345b" },
  "hockey-mask/030": { c: ["#94714d", "#a4725d", "#6c402d"], r: "#533e27" },
  "hockey-mask/031": { c: ["#543e27", "#575b64", "#a98554"], r: "#563e24" },
  "hockey-mask/032": { c: ["#906251", "#a77662", "#723c27"], r: "#533327" },
  "hockey-mask/033": { c: ["#292268", "#282ae2", "#675ccc"], r: "#221b5f" },
  "hockey-mask/034": { c: ["#143d96", "#e2cf28", "#c3511b"], r: "#0d2b6d" },
  "hockey-mask/035": { c: ["#44474f", "#808289", "#909894"], r: "#393b42" },
  "hockey-mask/036": { c: ["#b48d2c", "#8e8d7b", "#494d50"], r: "#664f14" },
  "hockey-mask/037": { c: ["#c5a31b", "#af5a18", "#e56743"], r: "#6d5a0d" },
  "hockey-mask/038": { c: ["#443836", "#db8c2e", "#a88564"], r: "#443836" },
  "hockey-mask/039": { c: ["#907e51", "#317e11", "#9e1616"], r: "#534727" },
  "hockey-mask/040": { c: ["#403d3b", "#898480", "#b29276"], r: "#403d3a" },
  "hockey-mask/041": { c: ["#2c414e", "#677780", "#375262"], r: "#274253" },
  "hockey-mask/042": { c: ["#a98238", "#4e4848", "#df651e"], r: "#5f481b" },
  "hockey-mask/043": { c: ["#1b52c5", "#1a72bf", "#2362e1"], r: "#0d2c6d" },
  "hockey-mask/044": { c: ["#1b9ec5", "#3b335b", "#4e4c5b"], r: "#0d576d" },
  "hockey-mask/045": { c: ["#394444", "#8a4b13", "#e5de43"], r: "#384242" },
  "hockey-mask/046": { c: ["#c5741b", "#b9814e", "#504c49"], r: "#6d400d" },
  "hockey-mask/047": { c: ["#918850", "#7b8685", "#4b5049"], r: "#534e27" },
  "hockey-mask/048": { c: ["#c59a1b", "#5c4132", "#ba926d"], r: "#6d550d" },
  "hockey-mask/049": { c: ["#43679d", "#3b4868", "#7687b2"], r: "#223858" },
  "hockey-mask/050": { c: ["#78686e", "#4b4744", "#99928f"], r: "#41393c" },
  "hockey-mask/051": { c: ["#c5a81b", "#656572", "#8d8d9b"], r: "#6d5c0d" },
  "hockey-mask/052": { c: ["#c5a11b", "#e2b028", "#874612"], r: "#6d580d" },
  "hockey-mask/053": { c: ["#7d6863", "#2f6eda", "#354c93"], r: "#443936" },
  "hockey-mask/054": { c: ["#40403b", "#86837c", "#9a958e"], r: "#40403a" },
  "hockey-mask/055": { c: ["#ac5235", "#b9506d", "#b5783b"], r: "#612b19" },
  "hockey-mask/056": { c: ["#602b1b", "#a78562", "#98938f"], r: "#632917" },
  "hockey-mask/057": { c: ["#a6433b", "#804b3f", "#e35b45"], r: "#5e221d" },
  "hockey-mask/058": { c: ["#1bc1c5", "#333c5b", "#80818a"], r: "#0d6b6d" },
  "hockey-mask/059": { c: ["#ad8633", "#335c41", "#2fcf61"], r: "#624a18" },
  "hockey-mask/060": { c: ["#be9e22", "#b39318", "#901420"], r: "#6c590e" },
  "hockey-mask/061": { c: ["#8c944d", "#dca32e", "#ce7d5a"], r: "#4e5327" },
  "hockey-mask/062": { c: ["#c51b1d", "#d83155", "#e54359"], r: "#6d0d0f" },
  "hockey-mask/063": { c: ["#889051", "#5c3833", "#e5be43"], r: "#4e5327" },
  "hockey-mask/064": { c: ["#6a637e", "#828089", "#373962"], r: "#3a3645" },
  "hockey-mask/065": { c: ["#534d4d", "#a35816", "#504e49"], r: "#403b3a" },
  "hockey-mask/066": { c: ["#a37016", "#7e2711", "#128730"], r: "#6d4b0d" },
  "hockey-mask/067": { c: ["#664214", "#ae8038", "#874212"], r: "#6a4310" },
  "hockey-mask/068": { c: ["#565190", "#e26128", "#9f2d16"], r: "#2b2753" },
  "hockey-mask/069": { c: ["#64777d", "#45474a", "#909298"], r: "#364144" },
  "hockey-mask/070": { c: ["#815122", "#7d4211", "#ce843c"], r: "#643c16" },
  "hockey-mask/071": { c: ["#439f32", "#335b48", "#60de46"], r: "#25601a" },
  "hockey-mask/072": { c: ["#0f296c", "#9d151b", "#195db9"], r: "#0d296d" },
  "hockey-mask/073": { c: ["#9d7643", "#a3244e", "#50494a"], r: "#584122" },
  "hockey-mask/074": { c: ["#895190", "#847990", "#58525b"], r: "#4f2753" },
  "hockey-mask/075": { c: ["#4e7692", "#112f7e", "#6386a7"], r: "#274153" },
  "hockey-mask/076": { c: ["#b6812a", "#e22928", "#ac2524"], r: "#674713" },
  "hockey-mask/077": { c: ["#263a54", "#2d4d62", "#344065"], r: "#243a56" },
  "hockey-mask/078": { c: ["#2f45b1", "#808489", "#494b50"], r: "#162364" },
  "hockey-mask/079": { c: ["#bc8f25", "#113580", "#4f5049"], r: "#6b5010" },
  "hockey-mask/080": { c: ["#6d756c", "#a72617", "#5c5f57"], r: "#3b403a" },
  "hockey-mask/081": { c: ["#869341", "#3d7e73", "#4f6633"], r: "#4f5723" },
  "hockey-mask/082": { c: ["#906e51", "#898680", "#514e48"], r: "#533c27" },
  "hockey-mask/083": { c: ["#c51b41", "#7e1126", "#e14763"], r: "#6d0d23" },
  "hockey-mask/084": { c: ["#63737d", "#3f4550", "#6c747a"], r: "#363f44" },
  "hockey-mask/085": { c: ["#c5a31b", "#835f12", "#625837"], r: "#6d5a0d" },
  "hockey-mask/086": { c: ["#475f99", "#84604a", "#6d80bb"], r: "#243356" },
  "hockey-mask/087": { c: ["#4e2c2c", "#836649", "#aa8860"], r: "#532827" },
  "hockey-mask/088": { c: ["#b08530", "#b58d54", "#795a3d"], r: "#644a16" },
  "hockey-mask/089": { c: ["#3b403f", "#77786f", "#b2a276"], r: "#3a4040" },
  "hockey-mask/090": { c: ["#6c110f", "#e0331f", "#623a37"], r: "#6d100d" },
  "hockey-mask/091": { c: ["#4f392b", "#736963", "#cd8e5b"], r: "#533827" },
  "hockey-mask/092": { c: ["#6c0f10", "#d3211d", "#9e1918"], r: "#6d0d0e" },
  "hockey-mask/093": { c: ["#736a76", "#4b4448", "#7c76b2"], r: "#3f3a41" },
  "hockey-mask/094": { c: ["#879051", "#e2a528", "#e19f47"], r: "#4d5327" },
  "hockey-mask/095": { c: ["#6c100f", "#117e12", "#e4c13a"], r: "#6d0f0d" },
  "hockey-mask/096": { c: ["#6c100f", "#e23428", "#921414"], r: "#6d0f0d" },
  "hockey-mask/097": { c: ["#61321a", "#a6662f", "#e5a342"], r: "#643016" },
  "hockey-mask/098": { c: ["#9f7342", "#816749", "#b29575"], r: "#593f21" },
  "hockey-mask/099": { c: ["#777369", "#8d867c", "#5a5851"], r: "#413f39" },
  "hockey-mask/100": { c: ["#756f6c", "#9a3224", "#8a8681"], r: "#403d3a" },
  "hockey-mask/101": { c: ["#3b5169", "#6288a7", "#76b2b2"], r: "#273c53" },
  "cigar/01": { c: ["#6b7c65", "#bf1ac1", "#9e9a8a"], r: "#3a4337" },
  "cigar/02": { c: ["#6c320f", "#e2ae28", "#834916"], r: "#6d320d" },
  "cigar/03": { c: ["#145a94", "#b96819", "#3c85e4"], r: "#0d426d" },
  "cigar/04": { c: ["#2d97b4", "#624dbc", "#123887"], r: "#145566" },
  "cigar/05": { c: ["#489896", "#792f16", "#4e8a6b"], r: "#255554" },
  "cigar/06": { c: ["#6c6e75", "#416fb3", "#631287"], r: "#3a3b40" },
  "cigar/07": { c: ["#b5ad2b", "#bf861a", "#873312"], r: "#676214" },
  "cigar/08": { c: ["#ac9b35", "#354c5e", "#494b50"], r: "#615719" },
  "cigar/09": { c: ["#bb1bc5", "#7a818f", "#5a5d66"], r: "#670d6d" },
  "cigar/10": { c: ["#835a12", "#e2b128", "#c8cd5a"], r: "#6d4a0d" },
  "cigar/11": { c: ["#756c6c", "#816b49", "#9a9381"], r: "#403a3a" },
  "cigar/12": { c: ["#c59c1b", "#898080", "#874d12"], r: "#6d550d" },
  "cigar/13": { c: ["#2b3150", "#dc28e2", "#749db1"], r: "#272f53" },
  "cigar/14": { c: ["#902a90", "#995a3c", "#862213"], r: "#621862" },
  "cigar/15": { c: ["#1b87c5", "#e2af28", "#c5341b"], r: "#0d4a6d" },
  "cigar/16": { c: ["#6f6c75", "#89794d", "#9242e5"], r: "#3d3a40" },
  "cigar/17": { c: ["#756c6c", "#7e2f11", "#928252"], r: "#403a3a" },
  "cigar/18": { c: ["#756c6c", "#7c3117", "#8f7a50"], r: "#403a3a" },
  "cigar/19": { c: ["#1831af", "#6518ae", "#4adea2"], r: "#0d1d6d" },
  "cigar/20": { c: ["#b48b19", "#7e6111", "#e12c2f"], r: "#6d540d" },
  "cigar/21": { c: ["#74756c", "#4b4544", "#872412"], r: "#40403a" },
  "cigar/22": { c: ["#6c280f", "#8b4c32", "#ca805b"], r: "#6d270d" },
  "cigar/23": { c: ["#bb8b1a", "#64287e", "#909298"], r: "#6d510d" },
  "cigar/24": { c: ["#ad1a18", "#8f7a8b", "#871214"], r: "#6d0f0d" },
  "cigar/25": { c: ["#75239d", "#9d4fbb", "#831ab5"], r: "#4c1268" },
  "cigar/26": { c: ["#756e6c", "#7e1f11", "#907851"], r: "#403b3a" },
  "cigar/27": { c: ["#517e90", "#8e1413", "#968f99"], r: "#274753" },
  "cigar/28": { c: ["#bdae23", "#d5b81d", "#b28f76"], r: "#6c620f" },
  "cigar/29": { c: ["#9cc51b", "#357e11", "#709514"], r: "#556d0d" },
  "cigar/30": { c: ["#7d9051", "#555c58", "#909897"], r: "#465327" },
  "cigar/31": { c: ["#66508e", "#e2bb28", "#8d5dca"], r: "#372753" },
  "cigar/32": { c: ["#6c7575", "#a83e1a", "#124e87"], r: "#3a4040" },
  "cigar/33": { c: ["#b6b019", "#e2b828", "#122787"], r: "#6d690d" },
  "cigar/34": { c: ["#0f3a6c", "#627ea7", "#46aae2"], r: "#0d3a6d" },
  "cigar/35": { c: ["#c59c1b", "#7e1164", "#921727"], r: "#6d560d" },
  "cigar/36": { c: ["#9d9343", "#7e1124", "#918051"], r: "#585222" },
  "cigar/37": { c: ["#672c13", "#1f1d72", "#b3733c"], r: "#6b2a0f" },
  "cigar/38": { c: ["#2c2c74", "#79161d", "#1873ad"], r: "#1f1f5c" },
  "cigar/39": { c: ["#1b1763", "#28e1e0", "#192ab8"], r: "#171367" },
  "cigar/40": { c: ["#895190", "#5b6463", "#872d12"], r: "#4f2753" },
  "cigar/41": { c: ["#2386bd", "#117e3b", "#872c12"], r: "#0f4a6c" },
  "cigar/42": { c: ["#136f8d", "#288fe2", "#16a166"], r: "#0d556d" },
  "cigar/43": { c: ["#a37516", "#808589", "#586d9d"], r: "#6d4e0d" },
  "cigar/44": { c: ["#711bc5", "#a21662", "#e54379"], r: "#3e0d6d" },
  "cigar/45": { c: ["#7c7a64", "#89544d", "#949386"], r: "#444337" },
  "cigar/46": { c: ["#1bc57c", "#7d6312", "#7f53d5"], r: "#0d6d44" },
  "cigar/47": { c: ["#0f6c31", "#e2e028", "#53cb3a"], r: "#0d6d31" },
  "cigar/48": { c: ["#753c10", "#e22899", "#e3b433"], r: "#6d380d" },
  "cigar/49": { c: ["#663a14", "#a5661a", "#872412"], r: "#6a3910" },
  "cigar/50": { c: ["#75706c", "#75451a", "#c2892d"], r: "#403d3a" },
  "ginger-cookie/001": { c: ["#ebb933", "#e4543a", "#ebb933"], r: "#795d11" },
  "ginger-cookie/002": { c: ["#ebb633", "#bd9260", "#5a2421"], r: "#795b11" },
  "ginger-cookie/003": { c: ["#eb8f33", "#b98765", "#b14a5a"], r: "#794511" },
  "ginger-cookie/004": { c: ["#eb9433", "#cf8c40", "#ce231b"], r: "#794811" },
  "ginger-cookie/005": { c: ["#9e745d", "#6f4026", "#a78a76"], r: "#574033" },
  "ginger-cookie/006": { c: ["#703a13", "#ab856a", "#ebc733"], r: "#46240c" },
  "ginger-cookie/007": { c: ["#5c341f", "#8c7161", "#ebc633"], r: "#3d2315" },
  "ginger-cookie/008": { c: ["#ebc933", "#91e33b", "#33eb38"], r: "#796611" },
  "ginger-cookie/009": { c: ["#136abe", "#0b286f", "#14c6c1"], r: "#0f3f6e" },
  "ginger-cookie/010": { c: ["#3378eb", "#3364eb", "#e54b38"], r: "#113879" },
  "ginger-cookie/011": { c: ["#33a9eb", "#3096ce", "#0e5d89"], r: "#115479" },
  "ginger-cookie/012": { c: ["#5ebdbf", "#789fa1", "#672427"], r: "#276163" },
  "ginger-cookie/013": { c: ["#338aeb", "#e22717", "#30d78c"], r: "#114279" },
  "ginger-cookie/014": { c: ["#a37d7b", "#4ec77b", "#33ebe2"], r: "#543736" },
  "ginger-cookie/015": { c: ["#eb9133", "#eaeb33", "#e23b5f"], r: "#794611" },
  "ginger-cookie/016": { c: ["#8f6564", "#b6676a", "#592321"], r: "#543736" },
  "ginger-cookie/017": { c: ["#e7ce37", "#b66b12", "#cfc34e"], r: "#796b11" },
  "ginger-cookie/018": { c: ["#3ad59e", "#0c7e56", "#3edfa5"], r: "#187252" },
  "ginger-cookie/019": { c: ["#953ee0", "#227fd6", "#54118d"], r: "#491377" },
  "ginger-cookie/020": { c: ["#ea3381", "#cf3f7b", "#4fcfc0"], r: "#79113d" },
  "ginger-cookie/021": { c: ["#0c7820", "#3dbf7b", "#16c8db"], r: "#0a4815" },
  "ginger-cookie/022": { c: ["#966868", "#483232", "#a37b7b"], r: "#543636" },
  "ginger-cookie/023": { c: ["#a37b7b", "#688096", "#35404c"], r: "#543636" },
  "ginger-cookie/024": { c: ["#966868", "#a37b7b", "#483232"], r: "#543636" },
  "ginger-cookie/025": { c: ["#770c34", "#a14559", "#e78037"], r: "#480a21" },
  "ginger-cookie/026": { c: ["#eb9230", "#eb4c33", "#33c627"], r: "#794711" },
  "ginger-cookie/027": { c: ["#eb4433", "#cb1714", "#720f0c"], r: "#791a11" },
  "ginger-cookie/028": { c: ["#a37f7b", "#d91c2c", "#2f59db"], r: "#543936" },
  "ginger-cookie/029": { c: ["#d0ac15", "#d9151e", "#483432"], r: "#796510" },
  "ginger-cookie/030": { c: ["#a3807b", "#d8192a", "#e9c634"], r: "#543a36" },
  "ginger-cookie/031": { c: ["#e1b216", "#be1322", "#ebc033"], r: "#796111" },
  "ginger-cookie/032": { c: ["#2871b2", "#dd1638", "#a3807b"], r: "#18446b" },
  "ginger-cookie/033": { c: ["#e83717", "#dceb33", "#eb9b33"], r: "#792111" },
  "ginger-cookie/034": { c: ["#df933f", "#91c114", "#da162a"], r: "#764814" },
  "ginger-cookie/035": { c: ["#eb4633", "#96eb33", "#31c425"], r: "#791c11" },
  "ginger-cookie/036": { c: ["#eb33bd", "#e18d3c", "#e93455"], r: "#79115f" },
  "ginger-cookie/037": { c: ["#e9ca24", "#eb3378", "#eb9033"], r: "#796911" },
  "ginger-cookie/038": { c: ["#eb8730", "#73470b", "#a3827b"], r: "#794211" },
  "ginger-cookie/039": { c: ["#145482", "#eb9433", "#c88e4b"], r: "#0c324e" },
  "ginger-cookie/040": { c: ["#e3c716", "#ebd433", "#625a1c"], r: "#796b11" },
  "ginger-cookie/041": { c: ["#6b360f", "#e92321", "#a333eb"], r: "#47240a" },
  "ginger-cookie/042": { c: ["#33c7eb", "#cb9f53", "#a2a975"], r: "#116579" },
  "ginger-cookie/043": { c: ["#a0745c", "#a78377", "#dccb29"], r: "#573f32" },
  "ginger-cookie/044": { c: ["#6f200b", "#974f3f", "#e23b41"], r: "#48170a" },
  "ginger-cookie/045": { c: ["#35b482", "#107b4e", "#b5433b"], r: "#1f6a4d" },
  "ginger-cookie/046": { c: ["#e4c338", "#e4eb33", "#8a470e"], r: "#796511" },
  "ginger-cookie/047": { c: ["#e3b716", "#ebc433", "#88590d"], r: "#796311" },
  "ginger-cookie/048": { c: ["#9da37b", "#483332", "#db4619"], r: "#4f5436" },
  "ginger-cookie/049": { c: ["#eb337a", "#d14d80", "#5a2220"], r: "#791139" },
  "ginger-cookie/050": { c: ["#b07a47", "#c38d5b", "#13c47a"], r: "#624428" },
  "ginger-cookie/051": { c: ["#be834d", "#e18b3d", "#12ba77"], r: "#654325" },
  "ginger-cookie/052": { c: ["#b3b95f", "#b9bd61", "#a3692d"], r: "#5c602a" },
  "ginger-cookie/053": { c: ["#e88a36", "#bd8757", "#986b84"], r: "#794211" },
  "ginger-cookie/054": { c: ["#e3923b", "#d48e47", "#5a2521"], r: "#784711" },
  "ginger-cookie/055": { c: ["#eb6133", "#c0634a", "#65241d"], r: "#792b11" },
  "ginger-cookie/056": { c: ["#bba763", "#483832", "#876a3e"], r: "#60542a" },
  "ginger-cookie/057": { c: ["#9433eb", "#8d6ba7", "#61b443"], r: "#481179" },
  "ginger-cookie/058": { c: ["#eb3378", "#eb3379", "#ce8649"], r: "#791138" },
  "ginger-cookie/059": { c: ["#a86634", "#d08238", "#5f321e"], r: "#5d351c" },
  "ginger-cookie/060": { c: ["#d88c46", "#e98b34", "#14cb7f"], r: "#724318" },
  "ginger-cookie/061": { c: ["#6f360b", "#853cc7", "#9d6632"], r: "#48240a" },
  "ginger-cookie/062": { c: ["#de7016", "#eb8633", "#20dca6"], r: "#793f11" },
  "ginger-cookie/063": { c: ["#9a7ba3", "#a37b8f", "#8b6b98"], r: "#4d3654" },
  "ginger-cookie/064": { c: ["#d22624", "#eb3c33", "#9da37b"], r: "#761514" },
  "ginger-cookie/065": { c: ["#a82e32", "#6b1110", "#ebb533"], r: "#651b1e" },
  "ginger-cookie/066": { c: ["#eb3341", "#ca4f58", "#c17925"], r: "#791119" },
  "ginger-cookie/067": { c: ["#cf883a", "#eb9333", "#c3132d"], r: "#6f471b" },
  "ginger-cookie/068": { c: ["#da903b", "#ebe033", "#ce50c2"], r: "#744816" },
  "ginger-cookie/069": { c: ["#d48a37", "#c4211a", "#e0933d"], r: "#714718" },
  "ginger-cookie/070": { c: ["#ac6511", "#c59059", "#e92022"], r: "#643c0e" },
  "ginger-cookie/071": { c: ["#eb9f33", "#e79322", "#eb3d33"], r: "#794e11" },
  "ginger-cookie/072": { c: ["#e18b2b", "#eb9433", "#eb33ce"], r: "#794711" },
  "ginger-cookie/073": { c: ["#a07862", "#6b3d23", "#a3867b"], r: "#564034" },
  "ginger-cookie/074": { c: ["#693611", "#eb3345", "#b1533f"], r: "#46240b" },
  "ginger-cookie/075": { c: ["#743b0e", "#eb6533", "#127b0e"], r: "#48250a" },
  "ginger-cookie/076": { c: ["#ebcc33", "#eab830", "#38d3e6"], r: "#796811" },
  "ginger-cookie/077": { c: ["#b88c5d", "#c59159", "#6c4b29"], r: "#60462a" },
  "ginger-cookie/078": { c: ["#e09525", "#89580e", "#eba333"], r: "#794f11" },
  "ginger-cookie/079": { c: ["#5f381b", "#907764", "#16dd7d"], r: "#3f2512" },
  "ginger-cookie/080": { c: ["#eba633", "#c39952", "#d11815"], r: "#795211" },
  "ginger-cookie/081": { c: ["#e28e2b", "#eb9633", "#6d401e"], r: "#794911" },
  "ginger-cookie/082": { c: ["#eb7633", "#b1724d", "#754022"], r: "#793711" },
  "ginger-cookie/083": { c: ["#1996d1", "#51a9cc", "#a37b7b"], r: "#115779" },
  "ginger-cookie/084": { c: ["#c855c3", "#c25cc0", "#5c33eb"], r: "#682265" },
  "ginger-cookie/085": { c: ["#b68262", "#704125", "#ab8972"], r: "#5e3f2c" },
  "ginger-cookie/086": { c: ["#d47f30", "#8e4c0e", "#14cc7f"], r: "#724318" },
  "ginger-cookie/087": { c: ["#b9731a", "#ebb733", "#15c77d"], r: "#6f4510" },
  "ginger-cookie/088": { c: ["#ebdb33", "#b66a12", "#a3857b"], r: "#797011" },
  "ginger-cookie/089": { c: ["#cc7929", "#eb8c33", "#d6db2b"], r: "#724417" },
  "ginger-cookie/090": { c: ["#231965", "#6c0d83", "#0f4279"], r: "#161041" },
  "ginger-cookie/091": { c: ["#37e259", "#c2cb33", "#eb3b33"], r: "#127826" },
  "ginger-cookie/092": { c: ["#d77b41", "#e87536", "#c14251"], r: "#723a18" },
  "ginger-cookie/093": { c: ["#2393d0", "#5c9bc2", "#3dafe1"], r: "#145376" },
  "ginger-cookie/094": { c: ["#ac7e36", "#c29b5b", "#764a0c"], r: "#674b20" },
  "ginger-cookie/095": { c: ["#a27a7a", "#7b91a3", "#a37b7b"], r: "#543636" },
  "ginger-cookie/096": { c: ["#e8af35", "#e4a83a", "#d4a34a"], r: "#795811" },
  "ginger-cookie/097": { c: ["#c75d57", "#b86670", "#b86670"], r: "#672723" },
  "ginger-cookie/098": { c: ["#a39c7b", "#a39c7b", "#96a37b"], r: "#544f36" },
  "ginger-cookie/099": { c: ["#b48144", "#eaa333", "#7a4720"], r: "#644826" },
  "ginger-cookie/100": { c: ["#dea03f", "#abdc42", "#83531e"], r: "#764f14" },
  "kitten/01": { c: ["#5f7488", "#313d4a", "#7b90a3"], r: "#364554" },
  "kitten/02": { c: ["#948367", "#52442f", "#c49e5a"], r: "#544836" },
  "kitten/03": { c: ["#d58b1a", "#eb8933", "#51c3cd"], r: "#795011" },
  "kitten/04": { c: ["#c92a9d", "#eb339a", "#7c0c6d"], r: "#721859" },
  "kitten/05": { c: ["#35acd3", "#35cee8", "#0c447c"], r: "#195b71" },
  "kitten/06": { c: ["#0f6f41", "#43ad74", "#3fde85"], r: "#0a482a" },
  "kitten/07": { c: ["#777ca0", "#5a6dc4", "#e4272c"], r: "#363954" },
  "kitten/08": { c: ["#e9c021", "#ebd633", "#a37b7b"], r: "#796411" },
  "kitten/09": { c: ["#987659", "#c28e5b", "#573a28"], r: "#574333" },
  "kitten/10": { c: ["#e93173", "#6e120c", "#0c7576"], r: "#791136" },
  "kitten/11": { c: ["#987a6b", "#a3887b", "#71879c"], r: "#544036" },
  "kitten/12": { c: ["#86500d", "#e5b339", "#e93b34"], r: "#4e300b" },
  "kitten/13": { c: ["#aa15bf", "#e73690", "#eb4133"], r: "#640f70" },
  "kitten/14": { c: ["#323e48", "#5964c5", "#61778c"], r: "#202a32" },
  "kitten/15": { c: ["#483232", "#845c5c", "#a37b7b"], r: "#322020" },
  "kitten/16": { c: ["#5a0e6c", "#9441a7", "#c734e9"], r: "#3c0a48" },
  "kitten/17": { c: ["#15a1d4", "#7895a6", "#1a4f60"], r: "#115d79" },
  "kitten/18": { c: ["#549379", "#2b5e48", "#4e462d"], r: "#325848" },
  "kitten/19": { c: ["#5d8dc1", "#697197", "#c68c57"], r: "#264463" },
  "kitten/20": { c: ["#956868", "#483232", "#a37b7b"], r: "#543636" },
  "kitten/21": { c: ["#bc9656", "#364e4a", "#608a85"], r: "#634c27" },
  "kitten/22": { c: ["#ca252e", "#760c11", "#eb333d"], r: "#75151a" },
  "kitten/23": { c: ["#5e8088", "#e48817", "#4d566f"], r: "#364e54" },
  "kitten/24": { c: ["#d51e2c", "#ea3445", "#d54950"], r: "#791119" },
  "kitten/25": { c: ["#48b0c5", "#eb4433", "#ebb933"], r: "#215d69" },
  "kitten/26": { c: ["#c16a46", "#ce7550", "#e56f39"], r: "#673723" },
  "kitten/27": { c: ["#a8723f", "#7ba38f", "#e49639"], r: "#644426" },
  "kitten/28": { c: ["#4d8489", "#52b4cc", "#e79736"], r: "#2e4f52" },
  "kitten/29": { c: ["#7b9da3", "#7b9fa3", "#a37b7b"], r: "#364f54" },
  "kitten/30": { c: ["#6f0b0f", "#cc1425", "#6f0b13"], r: "#480a0c" },
  "kitten/31": { c: ["#eab933", "#86510d", "#c19142"], r: "#795d11" },
  "kitten/32": { c: ["#0c6e5d", "#3e936c", "#37e7ca"], r: "#0a483d" },
  "kitten/33": { c: ["#5f0b6f", "#ebc931", "#a51ec2"], r: "#3e0a48" },
  "kitten/34": { c: ["#0b106f", "#3d0b6f", "#7346a0"], r: "#0a0d48" },
  "kitten/35": { c: ["#246e0c", "#479d2b", "#71471a"], r: "#19480a" },
  "kitten/36": { c: ["#6a0b6f", "#cd1ec0", "#e833eb"], r: "#440a48" },
  "kitten/37": { c: ["#3e205b", "#683796", "#905ebf"], r: "#29153d" },
  "kitten/38": { c: ["#338eeb", "#3078e1", "#338aeb"], r: "#114579" },
  "kitten/39": { c: ["#48ca22", "#d8eb33", "#62eb33"], r: "#2a7614" },
  "kitten/40": { c: ["#77a84d", "#91e935", "#3c6e1e"], r: "#435f2b" },
  "kitten/41": { c: ["#9b51a4", "#5a2070", "#c650ce"], r: "#572e5c" },
  "kitten/42": { c: ["#69be1d", "#2b6f0b", "#38730b"], r: "#3f7212" },
  "kitten/43": { c: ["#292655", "#4f5f7b", "#631f2a"], r: "#1b1939" },
  "kitten/44": { c: ["#eb339d", "#2f3d4b", "#677e94"], r: "#79114d" },
  "kitten/45": { c: ["#eb9533", "#e4395a", "#4b60d3"], r: "#794811" },
  "kitten/46": { c: ["#324548", "#483532", "#62788e"], r: "#202f32" },
  "kitten/47": { c: ["#d8801d", "#864e0d", "#b0d332"], r: "#794811" },
  "kitten/48": { c: ["#3c6f0b", "#0b6f11", "#abcb28"], r: "#28480a" },
  "kitten/49": { c: ["#146f0b", "#8b0e16", "#6f5a0b"], r: "#0f480a" },
  "kitten/50": { c: ["#d417e7", "#20cae9", "#2e57ea"], r: "#6f1179" },
};

export function getGiftUpgradePalette(kind: string, upgradedVariant?: string | null): GiftUpgradePalette | null {
  if (!isValidGiftUpgradeVariant(kind, upgradedVariant)) return null;
  return PALETTES[`${kind}/${upgradedVariant}`] ?? null;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Murmur3 fmix32 avalanche so similar IDs scatter across all 32 bits.
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

function seededUnit(state: { value: number }): number {
  // mulberry32
  state.value = (state.value + 0x6d2b79f5) >>> 0;
  let t = state.value;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function shuffle<T>(items: readonly T[], state: { value: number }): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(seededUnit(state) * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const TILE_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [14, 14], // top-left
  [86, 16], // top-right
  [84, 84], // bottom-right
  [16, 86], // bottom-left
];

function parseHex(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

function mixHex(a: string, b: string, weightA: number): string {
  const [ar, ag, ab] = parseHex(a);
  const [br, bg, bb] = parseHex(b);
  const w = weightA;
  const r = Math.round(ar * w + br * (1 - w));
  const g = Math.round(ag * w + bg * (1 - w));
  const bl = Math.round(ab * w + bb * (1 - w));
  return `rgb(${r},${g},${bl})`;
}

/**
 * Generates a unique, soft mixed-color gradient pattern from the gift's real palette.
 * Positions and angles vary per gift id (or variant when no id is provided).
 * Uses precomputed rgba/rgb stops so scrolling grids avoid runtime color-mix evaluation.
 */
export function buildGiftUpgradeBackdropStyle(
  kind: string,
  upgradedVariant?: string | null,
  seed?: string,
): { tile: CSSProperties; dialog: CSSProperties; ribbon: string } | null {
  const palette = getGiftUpgradePalette(kind, upgradedVariant);
  if (!palette) return null;
  const s = { value: hashSeed(seed || `${kind}/${upgradedVariant}`) };
  const [t1, t2, t3] = shuffle(palette.c, s);
  const [d1, d2, d3] = shuffle(palette.c, s);
  const tileAnchors = shuffle(TILE_ANCHORS, s);
  const dialogAnchors = shuffle(
    [
      [14, 18],
      [86, 20],
      [20, 56],
      [80, 54],
      [50, 12],
    ] as const,
    s,
  );
  const jitter = (base: number, spread: number) =>
    Math.max(2, Math.min(98, Math.round(base + (seededUnit(s) * 2 - 1) * spread)));
  const range = (min: number, max: number) =>
    Math.round(min + seededUnit(s) * (max - min));

  const a1 = range(0, 360);
  const a2 = range(0, 360);

  const tx1 = jitter(tileAnchors[0][0], 12), ty1 = jitter(tileAnchors[0][1], 12);
  const tx2 = jitter(tileAnchors[1][0], 12), ty2 = jitter(tileAnchors[1][1], 12);
  const tx3 = jitter(tileAnchors[2][0], 12), ty3 = jitter(tileAnchors[2][1], 12);

  const tileBackground = [
    `radial-gradient(${range(56, 78)}% ${range(52, 74)}% at ${tx1}% ${ty1}%, ${rgba(t1, 0.9)} 0%, transparent ${range(68, 76)}%)`,
    `radial-gradient(${range(60, 82)}% ${range(54, 78)}% at ${tx2}% ${ty2}%, ${rgba(t2, 0.86)} 0%, transparent ${range(70, 78)}%)`,
    `radial-gradient(${range(62, 84)}% ${range(58, 80)}% at ${tx3}% ${ty3}%, ${rgba(t3, 0.88)} 0%, transparent ${range(72, 82)}%)`,
    `linear-gradient(${a1}deg, ${mixHex(t3, "#0c0d12", 0.72)}, ${mixHex(t2, "#101118", 0.48)})`,
  ].join(", ");

  const dx1 = jitter(dialogAnchors[0][0], 10), dy1 = jitter(dialogAnchors[0][1], 10);
  const dx2 = jitter(dialogAnchors[1][0], 10), dy2 = jitter(dialogAnchors[1][1], 10);
  const dx3 = jitter(dialogAnchors[2][0], 10), dy3 = jitter(dialogAnchors[2][1], 10);

  const dialogBackground = [
    `linear-gradient(180deg, rgba(16,17,23,0) 34%, rgba(16,17,23,0.42) 100%)`,
    `radial-gradient(${range(52, 74)}% ${range(38, 56)}% at ${dx1}% ${dy1}%, ${rgba(d1, 0.74)} 0%, transparent ${range(68, 76)}%)`,
    `radial-gradient(${range(54, 78)}% ${range(40, 60)}% at ${dx2}% ${dy2}%, ${rgba(d2, 0.68)} 0%, transparent ${range(70, 78)}%)`,
    `radial-gradient(${range(58, 82)}% ${range(42, 62)}% at ${dx3}% ${dy3}%, ${rgba(d3, 0.72)} 0%, transparent ${range(72, 80)}%)`,
    `linear-gradient(${a2}deg, ${mixHex(d1, "#13141a", 0.56)} 0%, ${mixHex(d2, "#16171d", 0.34)} 54%, ${mixHex(palette.r, "#131419", 0.48)} 100%)`,
  ].join(", ");

  return {
    tile: { backgroundImage: tileBackground, "--gift-ribbon": palette.r } as CSSProperties,
    dialog: { backgroundImage: dialogBackground, "--gift-ribbon": palette.r } as CSSProperties,
    ribbon: palette.r,
  };
}
