// 空のローカルDBに、論文ページを試せる架空の原稿を作る（pnpm seed:samples）。
// 2段組でアブストラクトのある論文、アブストラクトの無い下書き、和文の論文の3本。
// 和文は macOS に入っている書体を使う。書体が無い環境では作らない。
import fs from "node:fs";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { ingestPdf } from "../app/lib/ingest";
import * as repo from "../app/lib/repo";

if (
  process.env.DATABASE_URL ||
  process.env.BLOB_READ_WRITE_TOKEN ||
  process.env.PGLITE_DIR ||
  process.env.FILES_DIR
) {
  throw new Error("サンプルは既定のローカル保存先にだけ作成できます");
}

const JAPANESE_FONT = "/System/Library/Fonts/Supplemental/Arial Unicode.ttf";

type Block =
  | { h: string }
  | { p: string }
  | { figure: number[]; caption: string }
  | { table: string[][]; caption: string };

type Paper = {
  filename: string;
  title: string;
  authors: { name: string; affiliation: string }[];
  /** 見出しと本文。null ならアブストラクトを書かない */
  abstract: { heading: string; text: string; after: [string, string][] } | null;
  columns: 1 | 2;
  japanese?: boolean;
  body: Block[];
};

const W = 612;
const H = 792;
const MARGIN = 54;
const GAP = 22;
const ink = rgb(0.08, 0.08, 0.09);

async function render(paper: Paper): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  let regular: PDFFont, bold: PDFFont, italic: PDFFont;
  if (paper.japanese) {
    pdf.registerFontkit(fontkit);
    regular = await pdf.embedFont(fs.readFileSync(JAPANESE_FONT), {
      subset: true,
    });
    bold = italic = regular;
  } else {
    regular = await pdf.embedFont(StandardFonts.TimesRoman);
    bold = await pdf.embedFont(StandardFonts.TimesRomanBold);
    italic = await pdf.embedFont(StandardFonts.TimesRomanItalic);
  }
  const size = paper.japanese ? 8.6 : 9.4;
  const leading = paper.japanese ? 14 : 11.6;
  const columnWidth =
    paper.columns === 2 ? (W - MARGIN * 2 - GAP) / 2 : W - MARGIN * 2 - 90;
  const left = (column: number) =>
    paper.columns === 2 ? MARGIN + column * (columnWidth + GAP) : MARGIN + 45;

  let page = pdf.addPage([W, H]);
  let column = 0;
  let top = H - MARGIN;
  let y = top;
  let pageNumber = 1;

  const footer = () =>
    page.drawText(String(pageNumber), {
      x: W / 2 - 3,
      y: 30,
      size: 8,
      font: regular,
      color: ink,
    });
  const advance = (height: number) => {
    if (y - height >= MARGIN) return;
    if (column + 1 < paper.columns) column++;
    else {
      footer();
      page = pdf.addPage([W, H]);
      pageNumber++;
      column = 0;
      top = H - MARGIN;
    }
    y = top;
  };

  /** 単語（和文は1文字）ごとに折り返す */
  const wrap = (
    text: string,
    font: PDFFont,
    fontSize: number,
    width: number,
  ) => {
    const tokens = paper.japanese ? [...text] : text.split(/\s+/);
    const space = paper.japanese ? 0 : font.widthOfTextAtSize(" ", fontSize);
    const lines: { words: string[]; width: number }[] = [];
    let words: string[] = [];
    let used = 0;
    for (const token of tokens) {
      const w = font.widthOfTextAtSize(token, fontSize);
      const hangs = paper.japanese && /[、。，．）」』]/.test(token);
      if (words.length && used + space + w > width && !hangs) {
        lines.push({ words, width: used });
        words = [];
        used = 0;
      }
      used += (words.length ? space : 0) + w;
      words.push(token);
    }
    if (words.length) lines.push({ words, width: used });
    return lines;
  };

  const text = (
    content: string,
    o: {
      font?: PDFFont;
      fontSize?: number;
      lineHeight?: number;
      x?: number;
      width?: number;
      justify?: boolean;
      center?: boolean;
      indent?: number;
    } = {},
  ) => {
    const font = o.font ?? regular;
    const fontSize = o.fontSize ?? size;
    const lineHeight = o.lineHeight ?? leading;
    const width = o.width ?? columnWidth;
    const lines = wrap(content, font, fontSize, width - (o.indent ?? 0));
    lines.forEach((line, index) => {
      advance(lineHeight);
      y -= lineHeight;
      const x0 = (o.x ?? left(column)) + (index === 0 ? (o.indent ?? 0) : 0);
      const avail = width - (index === 0 ? (o.indent ?? 0) : 0);
      const last = index === lines.length - 1;
      const gaps = line.words.length - 1;
      const natural = paper.japanese
        ? 0
        : font.widthOfTextAtSize(" ", fontSize);
      const extra =
        o.justify && !last && gaps > 0 ? (avail - line.width) / gaps : 0;
      let x = o.center ? x0 + (avail - line.width) / 2 : x0;
      if (paper.japanese && !extra) {
        page.drawText(line.words.join(""), {
          x,
          y,
          size: fontSize,
          font,
          color: ink,
        });
        return;
      }
      for (const word of line.words) {
        page.drawText(word, { x, y, size: fontSize, font, color: ink });
        x += font.widthOfTextAtSize(word, fontSize) + natural + extra;
      }
    });
  };

  // 題名と著者は段をまたいで中央に置く
  const full = { x: MARGIN, width: W - MARGIN * 2, center: true };
  text(paper.title, {
    ...full,
    font: bold,
    fontSize: paper.japanese ? 16 : 17.5,
    lineHeight: 22,
  });
  y -= 10;
  const perRow = Math.min(paper.authors.length, 4);
  const cell = (W - MARGIN * 2) / perRow;
  for (let i = 0; i < paper.authors.length; i += perRow) {
    const row = paper.authors.slice(i, i + perRow);
    const offset = MARGIN + ((perRow - row.length) * cell) / 2;
    const rowTop = y;
    row.forEach((author, j) => {
      y = rowTop;
      const at = { x: offset + j * cell, width: cell, center: true };
      text(author.name, { ...at, fontSize: 10.5, lineHeight: 14 });
      text(author.affiliation, {
        ...at,
        font: italic,
        fontSize: 8.5,
        lineHeight: 11,
      });
    });
    y -= 8;
  }
  y -= 12;
  top = y;

  const heading = (label: string) => {
    advance(leading * 3);
    y -= 7;
    text(label, {
      font: bold,
      fontSize: paper.japanese ? 10 : 10.5,
      lineHeight: 14,
    });
    y -= 2;
  };
  const paragraph = (content: string) =>
    text(content, { justify: true, indent: paper.japanese ? size : 10 });

  if (paper.abstract) {
    heading(paper.abstract.heading);
    text(paper.abstract.text, { justify: true });
    for (const [label, value] of paper.abstract.after) {
      heading(label);
      text(value);
    }
  }

  let figures = 0;
  let tables = 0;
  for (const block of paper.body) {
    if ("h" in block) heading(block.h);
    else if ("p" in block) paragraph(block.p);
    else if ("figure" in block) {
      const height = 108;
      advance(height + 44);
      y -= 12;
      const x = left(column);
      page.drawRectangle({
        x,
        y: y - height,
        width: columnWidth,
        height,
        borderColor: rgb(0.75, 0.75, 0.78),
        borderWidth: 0.5,
      });
      const bar = (columnWidth - 40) / block.figure.length;
      block.figure.forEach((value, i) =>
        page.drawRectangle({
          x: x + 20 + i * bar + bar * 0.18,
          y: y - height + 14,
          width: bar * 0.64,
          height: (height - 30) * value,
          color: i % 2 ? rgb(0.82, 0.3, 0.24) : rgb(0.16, 0.38, 0.62),
        }),
      );
      y -= height + 4;
      text(
        `${paper.japanese ? "図" : "Figure"} ${++figures}: ${block.caption}`,
        {
          fontSize: size - 0.8,
          lineHeight: leading - 1,
        },
      );
      y -= 8;
    } else {
      const rowHeight = 13;
      advance(block.table.length * rowHeight + 40);
      y -= 8;
      text(`${paper.japanese ? "表" : "Table"} ${++tables}: ${block.caption}`, {
        fontSize: size - 0.8,
        lineHeight: leading - 1,
      });
      y -= 4;
      const x = left(column);
      const cellWidth = columnWidth / block.table[0].length;
      block.table.forEach((row, r) => {
        const line = (at: number, thickness: number) =>
          page.drawLine({
            start: { x, y: at },
            end: { x: x + columnWidth, y: at },
            thickness,
            color: ink,
          });
        if (r === 0) line(y, 0.8);
        y -= rowHeight;
        row.forEach((value, c) =>
          page.drawText(value, {
            x: x + c * cellWidth + 4,
            y: y + 3.5,
            size: size - 0.8,
            font: r === 0 ? bold : regular,
            color: ink,
          }),
        );
        if (r === 0) line(y, 0.4);
        if (r === block.table.length - 1) line(y, 0.8);
      });
      y -= 10;
    }
  }
  footer();
  return Buffer.from(await pdf.save());
}

// ---------- 架空の原稿 ----------

const crowd: Paper = {
  filename: "second-opinions_v3.pdf",
  title:
    "Second Opinions at Scale: How Crowd Workers Calibrate Their Trust in an AI Teammate That Explains Its Doubts",
  authors: [
    { name: "Hana Mihon", affiliation: "Sample Lab, Mihon University" },
    { name: "Taro Mihon", affiliation: "Sample Lab, Mihon University" },
    { name: "Aoi Sakurai", affiliation: "Sample Lab, Mihon University" },
  ],
  abstract: {
    heading: "ABSTRACT",
    text: "Crowd workers are increasingly paired with AI models that propose a label before the worker decides. Prior work shows that workers either over-rely on these proposals or ignore them, and that confidence scores alone do little to change either habit. We study a third option: an AI teammate that states what it is unsure about in a single sentence. In a pre-registered experiment with 412 workers and 9,888 image and text judgments, workers who saw a stated doubt overrode wrong proposals 31% more often while accepting correct ones at the same rate. The effect held for tasks outside a worker's experience and faded when doubts were shown on every item. We describe when a doubt is worth showing, release the task interface, and discuss what the result means for requesters who pay per judgment.",
    after: [
      [
        "CCS CONCEPTS",
        "• Human-centered computing – Empirical studies in collaborative and social computing; • Information systems – Crowdsourcing.",
      ],
      [
        "KEYWORDS",
        "crowdsourcing, human-AI collaboration, appropriate reliance, uncertainty, explanations",
      ],
    ],
  },
  columns: 2,
  body: [
    { h: "1 INTRODUCTION" },
    {
      p: "A requester who posts ten thousand labeling tasks rarely wants ten thousand unaided human judgments. The common pipeline now runs a model first and asks a person to confirm or correct its proposal. The pipeline is cheaper only if people correct the proposals that are wrong and leave the correct ones alone. In practice they do neither reliably. A worker who has seen forty correct proposals in a row tends to accept the forty-first without reading it, and a worker who has been burned twice tends to redo every item from scratch.",
    },
    {
      p: "Showing the model's confidence was meant to fix this. A proposal marked 55% should invite scrutiny and one marked 98% should not. Yet several studies report that a number next to a label changes behavior very little once the novelty wears off, in part because the number says nothing about what to look at. A worker who is told that the model is 55% sure that a bird is a marsh wren still has to work out what else it could be.",
    },
    {
      p: "This paper asks whether a short statement of doubt does better than a number. By a statement of doubt we mean one sentence that names the alternative the model considered and the feature that would separate the two, such as “could also be a sedge wren; check whether the back is streaked.” The sentence costs a worker roughly two seconds to read. We ask whether those two seconds buy better decisions, for whom, and how often the sentence can be shown before workers stop reading it.",
    },
    {
      figure: [0.42, 0.44, 0.47, 0.71, 0.5, 0.83],
      caption:
        "Share of wrong proposals that workers overrode, by condition. Pairs show novice and experienced workers.",
    },
    {
      p: "We make three contributions. First, we report a pre-registered between-subjects experiment with 412 workers comparing no signal, a confidence score, and a stated doubt across two task types. Second, we show that the benefit of a stated doubt depends on how selectively it is shown, and we estimate the rate at which it stops helping. Third, we release the interface and the full set of judgments so that the analysis can be repeated on other tasks.",
    },
    { h: "2 RELATED WORK" },
    {
      p: "Appropriate reliance has been studied under several names. Work on automation bias describes people who follow a tool into an error they would have caught alone. Work on algorithm aversion describes the opposite: people who abandon a tool after seeing it fail once, even when it outperforms them on average. Both lines agree that the behavior is shaped by what people observe about the tool early on and that it is slow to change afterward.",
    },
    {
      p: "Explanations were proposed as a remedy and have a mixed record. Feature highlights and example-based explanations often raise agreement with the model whether or not the model is right, which improves accuracy only when the model is already better than the person. Explanations that take effort to read help the people who read them and are skipped by the rest. Our stated doubts differ from these in that they argue against the proposal rather than for it.",
    },
    {
      p: "Crowd work adds constraints that laboratory studies of decision support do not face. Workers are paid per task, so every second spent reading is unpaid unless it prevents a rejection. Requesters see only the final label. Any signal that slows workers down without a visible gain in quality will be dropped by one side or the other, which is why we report time per judgment next to accuracy throughout.",
    },
    { h: "3 METHOD" },
    {
      p: "We recruited 412 workers from a general-purpose crowd platform and paid a fixed rate equivalent to the regional minimum wage for the median completion time. Each worker completed 24 judgments in one of two task types: identifying bird species in photographs, or deciding whether a product review described a defect. The model's proposals were correct on 75% of items, and the wrong proposals were fixed in advance so that every worker in a task type saw the same errors.",
    },
    {
      table: [
        ["Condition", "Workers", "Items", "Sec/item"],
        ["No signal", "137", "3,288", "11.4"],
        ["Confidence", "138", "3,312", "11.9"],
        ["Stated doubt", "137", "3,288", "13.2"],
      ],
      caption: "Participants and median time per judgment in each condition.",
    },
    {
      p: "Workers were assigned at random to one of three conditions. In the no-signal condition they saw the proposed label only. In the confidence condition they also saw the model's probability for that label. In the stated-doubt condition they saw one sentence naming the runner-up label and a distinguishing feature, generated from the model's top two classes and a fixed table of features written by two of the authors before data collection.",
    },
    {
      p: "Our primary outcome was the share of wrong proposals that a worker overrode with the correct label. The secondary outcomes were the share of correct proposals accepted and the time per judgment. We registered the hypotheses, the exclusion rule for workers who failed two attention checks, and the mixed-effects model before recruiting. Twenty-three workers were excluded under the rule and replaced.",
    },
    { h: "4 RESULTS" },
    {
      p: "Workers in the stated-doubt condition overrode 62% of wrong proposals, against 47% with a confidence score and 44% with no signal. The difference between a stated doubt and a confidence score was 15 percentage points, or 31% in relative terms, and it was present in both task types. Acceptance of correct proposals did not differ between conditions, which rules out the reading that workers simply became more skeptical of everything.",
    },
    {
      p: "The gain was largest for workers with no prior experience of the task type. Novices who saw a stated doubt overrode wrong proposals almost as often as experienced workers who saw nothing. We read this as evidence that the sentence supplies the knowledge of what to check, which is what experience would otherwise provide. Experienced workers improved as well, by a smaller margin.",
    },
    {
      figure: [0.83, 0.8, 0.74, 0.61, 0.52, 0.47],
      caption:
        "Override rate for wrong proposals as the share of items carrying a stated doubt rises from 10% to 100%.",
    },
    {
      p: "A follow-up with 180 additional workers varied how often a doubt was shown. When the sentence appeared on a quarter of items, chosen by the model's own margin, the override rate stayed high. When it appeared on every item, the rate fell to the level of the confidence condition by the end of the session. Reading time per sentence fell in step, from 2.1 seconds on the first items to 0.6 seconds on the last.",
    },
    {
      p: "Stated doubts cost time. The median judgment took 13.2 seconds against 11.4 with no signal. For a requester paying per judgment, the question is whether the fewer wrong labels justify sixteen percent more labor. On our tasks the cost per correct label fell by nine percent, because fewer items needed a second worker to reach agreement.",
    },
    { h: "5 DISCUSSION" },
    {
      p: "The result suggests that the useful part of an uncertainty signal is the direction it gives and not its magnitude. A number tells a worker how hard to look. A stated doubt tells the worker where. People appear to be poor at converting the first into the second on their own, particularly in a domain they do not know.",
    },
    {
      p: "The decline under constant exposure has a practical consequence. A doubt has to be rationed, and the rationing rule matters more than the wording. We used the margin between the top two classes, which is available from any classifier. Systems that show a caveat on every output should expect that caveat to be read for the first few minutes and then not at all.",
    },
    {
      p: "Our study has limits. Both tasks had a single correct answer and a small set of plausible alternatives, which made a one-sentence doubt easy to write. Tasks with open-ended answers may not admit one. The feature table was written by hand, and a generated table could be wrong in ways that mislead. We also measured a single session; we do not know whether the benefit survives weeks of daily work.",
    },
    { h: "6 CONCLUSION" },
    {
      p: "Telling crowd workers what an AI teammate is unsure about, in one sentence and on a minority of items, helped them catch its errors without making them distrust its correct answers. The gain was greatest for workers new to the task. We hope the released interface and data make it easy to test the same idea on tasks where being wrong costs more than a mislabeled bird.",
    },
    ...appendix(),
    { h: "REFERENCES" },
    {
      p: "[1] A. Sakurai and H. Mihon. 2025. Confidence scores do not travel: a replication across four crowd tasks. In Proceedings of the Sample Conference on Collective Intelligence. 112–124.",
    },
    {
      p: "[2] T. Mihon. 2024. Paying for attention: time, wages, and quality in assisted labeling. Sample Transactions on Social Computing 7, 2, Article 18, 26 pages.",
    },
    {
      p: "[3] R. Kisaragi, M. Hoshino, and H. Mihon. 2026. Explanations that argue back. In Proceedings of the Sample Symposium on Human–AI Interaction. 41–55.",
    },
  ],
};

/** 複数ページの表示を試せるよう、課題ごとの結果を付録として並べる */
function appendix(): Block[] {
  const tasks = [
    ["marsh wren and sedge wren", "streaking on the back", 0.58, 0.81],
    [
      "downy and hairy woodpecker",
      "bill length relative to the head",
      0.41,
      0.77,
    ],
    ["cooper's and sharp-shinned hawk", "shape of the tail tip", 0.36, 0.69],
    ["greater and lesser yellowlegs", "bill length and call", 0.44, 0.72],
    [
      "a cracked screen reported as a scratch",
      "whether the reviewer mentions touch input",
      0.52,
      0.8,
    ],
    [
      "late delivery reported as a defect",
      "whether the item itself is described",
      0.63,
      0.84,
    ],
    [
      "a missing part reported as poor quality",
      "whether a list of contents is given",
      0.47,
      0.78,
    ],
    [
      "a wrong size reported as damage",
      "whether measurements are quoted",
      0.55,
      0.79,
    ],
    [
      "battery drain reported as a charger fault",
      "whether another charger was tried",
      0.39,
      0.7,
    ],
    [
      "a software bug reported as hardware failure",
      "whether a reset changed anything",
      0.42,
      0.74,
    ],
  ] as const;
  const blocks: Block[] = [{ h: "A PER-ITEM RESULTS" }];
  tasks.forEach(([pair, feature, without, withDoubt], index) => {
    blocks.push({
      p: `Item ${index + 1} asked workers to separate ${pair}. The stated doubt pointed to ${feature}. Without a signal, ${Math.round(without * 100)}% of workers overrode the wrong proposal; with the stated doubt, ${Math.round(withDoubt * 100)}% did. Workers who overrode the proposal spent a median of ${(11 + index * 0.4).toFixed(1)} seconds on the item, and those who accepted it spent ${(8.5 + index * 0.3).toFixed(1)} seconds. In free-text comments, workers in the stated-doubt condition most often said that the sentence told them what to compare, while workers in the confidence condition most often said that they could not tell why the model was unsure.`,
    });
    blocks.push({
      p: `We also checked whether the doubt misled anyone on this item. Among workers who received a correct proposal with a doubt attached, ${96 - index}% still accepted it, which is within two points of the no-signal condition. The few who switched to the runner-up label were concentrated among workers with the shortest reading times, and their answers were corrected by the second worker assigned to the item in all but ${index % 3} cases.`,
    });
    if (index % 2 === 0)
      blocks.push({
        figure: [
          without,
          withDoubt,
          without * 0.9,
          withDoubt * 0.95,
          without * 1.1,
          withDoubt,
        ],
        caption: `Override rate on item ${index + 1} without a signal and with a stated doubt, in three successive thirds of the session.`,
      });
  });
  return blocks;
}

const cost: Paper = {
  filename: "aws-cost-draft-1130.pdf",
  title:
    "Do Cheaper Instances Really Cost Less? A Month of Measuring Price, Tail Latency, and Operator Time for a Small Research Cluster Running Bursty Evaluation Jobs",
  authors: [
    { name: "Ren Kisaragi", affiliation: "Sample Lab" },
    { name: "Mio Hoshino", affiliation: "Sample Lab" },
    { name: "Hana Mihon", affiliation: "Sample Lab" },
    { name: "Sora Asagiri", affiliation: "Sample Lab" },
    { name: "Yui Tachibana", affiliation: "Sample Lab" },
    { name: "Kai Minase", affiliation: "Sample Lab" },
    { name: "Taro Mihon", affiliation: "Sample Lab" },
  ],
  abstract: null,
  columns: 1,
  body: [
    { h: "1 Introduction" },
    {
      p: "Our lab runs evaluation jobs for language models on rented cloud instances. The jobs are bursty: nothing for days, then several hundred GPU-hours within a week before a deadline. Last spring the monthly bill tripled without a matching increase in work, and nobody could say why. This draft reports what we learned from instrumenting one month of usage and replaying it under four purchasing strategies.",
    },
    {
      p: "The usual advice is to move interruptible work to spot capacity and to reserve whatever runs all the time. Both pieces of advice assume that the cost of a strategy is the number on the invoice. For a group of our size it is not. A preempted job that loses forty minutes of progress costs forty minutes of compute and, more often than we expected, an hour of a student's evening.",
    },
    {
      figure: [0.35, 0.62, 0.48, 0.91, 0.55, 0.4, 0.73, 0.3],
      caption:
        "Daily spend over the measured month. The two peaks are the weeks before submission deadlines.",
    },
    { h: "2 What we measured" },
    {
      p: "We logged every instance launch and termination, the job that requested it, the price at the time, and whether the job finished, failed, or was preempted. We also asked the eleven lab members who launched jobs to note, in a shared sheet, each time they had to intervene by hand. The sheet is the weakest part of the data and we say so wherever a conclusion leans on it.",
    },
    {
      table: [
        ["Strategy", "Invoice", "Preempted", "Interventions"],
        ["On-demand only", "100%", "0", "9"],
        ["Spot with fallback", "46%", "61", "34"],
        ["Spot, checkpoint 10 min", "51%", "58", "12"],
        ["Reserved baseline + spot", "58%", "22", "7"],
      ],
      caption:
        "The measured month replayed under four strategies. Invoice is relative to on-demand.",
    },
    {
      p: "Spot with on-demand fallback produced the smallest invoice and the most interventions. Thirty-four times in the month someone had to restart or repair a job by hand. Checkpointing every ten minutes cut the interventions to twelve at a five-point increase in cost, mostly storage. A small reserved baseline with spot for the bursts cost more again and needed the least attention.",
    },
    { h: "3 Tail latency" },
    {
      p: "Evaluation jobs call a model-serving endpoint that we also host. Cheaper instance families served the median request as fast as the expensive ones and were three to four times slower at the 99th percentile. Because one evaluation issues several thousand requests in sequence, the tail dominates its running time. An instance that was 40% cheaper per hour finished the same evaluation 25% later, which erased most of the saving.",
    },
    {
      p: "We do not yet understand why the tail differs so much between families that advertise the same accelerator. Noisy neighbors, thermal throttling, and a slower network path are all consistent with what we see. We would welcome suggestions from anyone who has measured this properly.",
    },
    { h: "4 Open questions for readers" },
    {
      p: "We are unsure how to put a price on an intervention. Charging it at a student's stipend rate makes spot look bad; charging it at zero makes it look free. We are also unsure whether a month is long enough, since it contained two deadlines and may overstate how bursty we are. Comments on either point, or on anything that reads as obvious to someone who works on cloud systems, would help before we write the next version.",
    },
  ],
};

const disaster: Paper = {
  filename: "災害時位置推定_第2稿.pdf",
  title:
    "通信途絶下における無人航空機を用いた臨時無線網の構築と被災者端末の位置推定",
  authors: [
    { name: "見本 花", affiliation: "見本大学 大学院情報学研究科" },
    { name: "朝霧 空", affiliation: "見本大学 大学院情報学研究科" },
    { name: "橘 結衣", affiliation: "見本大学 工学部" },
    { name: "水無瀬 海", affiliation: "見本大学 工学部" },
    { name: "見本 太郎", affiliation: "見本大学 大学院情報学研究科" },
  ],
  abstract: {
    heading: "概要",
    text: "大規模災害の直後には基地局の倒壊や停電によって携帯電話網が使えなくなり、被災者の所在を把握する手段が失われる。本研究では、無人航空機に小型の無線中継器を搭載して被災地の上空に臨時の無線網を構築し、被災者のスマートフォンが発する電波の受信強度から端末の位置を推定する手法を提案する。提案手法は機体の飛行経路を推定の不確かさが大きい領域へ逐次的に更新する点に特徴がある。山間部を模した実験場で3機を用いて評価した結果、固定経路の巡回と比べて位置推定の誤差の中央値を41%減らし、全端末の発見に要する時間を約半分に短縮した。",
    after: [
      [
        "キーワード",
        "災害時通信，無人航空機，位置推定，受信信号強度，経路計画",
      ],
    ],
  },
  columns: 2,
  japanese: true,
  body: [
    { h: "1. はじめに" },
    {
      p: "地震や豪雨などの大規模災害では、発生から72時間以内の救助が生存率を大きく左右する。しかし災害の直後には、基地局の倒壊、伝送路の断絶、停電が重なり、被災地の携帯電話網が広い範囲で使えなくなる。被災者が自分の居場所を伝えられず、救助隊も捜索の範囲を絞り込めない状況が生じる。",
    },
    {
      p: "この問題に対し、無人航空機に無線中継器を載せて上空から通信を提供する研究が進められてきた。上空の中継器は地上の障害物の影響を受けにくく、道路が寸断された地域にも短時間で到達できる。一方で、機体の飛行時間は30分程度に限られ、限られた時間でどこを飛ぶかが性能を決める。",
    },
    {
      p: "本研究では、臨時の無線網を通信の手段としてだけでなく、被災者の端末を探す計測器としても使う。端末が周期的に発する探索信号を複数の機体で受信し、受信強度の差から端末の位置を推定する。さらに、推定の不確かさが大きい領域へ機体を向かわせるよう飛行経路を逐次的に更新する。",
    },
    {
      figure: [0.9, 0.52, 0.78, 0.41, 0.66, 0.33],
      caption:
        "固定経路と提案手法の位置推定誤差。3つの地形での中央値を並べた。",
    },
    { h: "2. 関連研究" },
    {
      p: "受信信号強度に基づく位置推定は屋内測位の分野で長く研究されてきた。電波の減衰を距離の関数として表し、複数の受信点からの距離を組み合わせて位置を求める。屋外の被災地では建物の倒壊や地形によって減衰の様子が場所ごとに異なり、事前に求めた減衰の係数をそのまま使うと誤差が大きくなる。",
    },
    {
      p: "無人航空機の経路計画については、領域を一様に覆う巡回経路を求める研究が多い。一様な巡回は端末がどこにあっても一定の時間内に発見できる利点があるが、すでに位置が分かった端末の周辺にも同じだけ時間を使う。本研究は推定の途中経過を経路に反映する点でこれらと異なる。",
    },
    { h: "3. 提案手法" },
    {
      p: "提案手法は、受信、推定、経路更新の3つの処理を10秒の周期で繰り返す。各機体は受信した探索信号の端末識別子、受信強度、受信時の自機の位置を記録し、機体間の無線回線で共有する。地上局は集めた記録から各端末の位置の確率分布を粒子フィルタで更新する。",
    },
    {
      p: "減衰の係数は場所ごとに異なるため、位置と同時に推定する。具体的には各粒子に位置と減衰の係数を持たせ、同じ端末を異なる高度と方位から受信した記録が増えるにつれて両方が絞り込まれるようにした。係数を固定した場合と比べ、樹木の多い領域での誤差が大きく下がった。",
    },
    {
      table: [
        ["手法", "誤差の中央値", "発見までの時間"],
        ["固定経路", "38.2 m", "17分40秒"],
        ["貪欲法", "29.5 m", "12分10秒"],
        ["提案手法", "22.6 m", "9分05秒"],
      ],
      caption: "山間部を模した実験場での結果（端末12台，3機）。",
    },
    {
      p: "経路更新では、全端末の位置分布のエントロピーの総和が最も大きく減ると見込まれる地点を各機体の次の目的地とする。機体どうしが同じ地点に集まらないよう、先に目的地を決めた機体の観測を仮に反映してから次の機体の目的地を選ぶ。残りの飛行時間で帰還できない地点は候補から外す。",
    },
    { h: "4. 評価実験" },
    {
      p: "山間部を模した約600メートル四方の実験場に、探索信号を発する端末を12台置いた。端末の半数は樹木の下、4分の1は建物の陰、残りは開けた場所に置いた。機体は3機で、高度は40メートルから80メートルの範囲で変えた。比較の対象は、領域を一様に覆う固定経路と、最も近い未探索の区画へ向かう貪欲法である。",
    },
    {
      p: "提案手法の位置推定誤差の中央値は22.6メートルで、固定経路の38.2メートルから41%減った。全端末を発見するまでの時間は9分5秒で、固定経路の約半分だった。樹木の下に置いた端末で差が最も大きく、開けた場所の端末では3手法の差は小さかった。",
    },
    {
      figure: [0.3, 0.45, 0.58, 0.72, 0.85, 0.93],
      caption: "飛行開始からの経過時間と発見した端末の割合（提案手法）。",
    },
    {
      p: "機体を2機に減らすと、誤差の中央値は31.0メートルまで悪化した。受信点の方位が偏り、機体と端末を結ぶ方向の不確かさが残るためである。4機に増やした場合の改善はわずかで、この広さの領域では3機が費用との釣り合いがよい。",
    },
    { h: "5. 考察" },
    {
      p: "提案手法は、端末が探索信号を発し続けることを前提としている。電池が切れた端末や、機内モードに設定された端末は見つけられない。発災から時間が経つほど応答する端末が減るため、機体をどれだけ早く現地へ運べるかが実用上の制約になる。",
    },
    {
      p: "また、端末の位置は被災者の位置と一致するとは限らない。避難の途中で端末を落とした場合や、複数の端末を持つ場合がある。推定した位置は捜索の範囲を絞る手がかりであり、救助の判断は現地の情報と合わせて行う必要がある。個人の位置を扱うため、平時の利用を防ぐ運用上の取り決めも欠かせない。",
    },
    { h: "6. おわりに" },
    {
      p: "本研究では、無人航空機による臨時の無線網を用いて被災者の端末の位置を推定し、推定の不確かさに応じて飛行経路を更新する手法を提案した。実験場での評価では、固定経路の巡回と比べて誤差を41%減らし、発見までの時間を約半分にした。今後は夜間や降雨時の評価と、自治体の防災訓練での実証を進める。",
    },
    { h: "参考文献" },
    {
      p: "[1] 見本太郎，見本花：受信強度と減衰係数の同時推定による屋外測位，見本情報学会論文誌，Vol. 12，No. 3，pp. 201–214（2025）．",
    },
    {
      p: "[2] 朝霧空，橘結衣：複数の無人航空機による探索領域の動的な分担，見本研究会報告，pp. 33–40（2026）．",
    },
  ],
};

// ---------- 登録 ----------

const people: Record<string, string> = {
  U01HANA: "見本 花",
  U02TARO: "見本 太郎",
  U03AOI: "桜井 葵",
  U04REN: "如月 蓮",
  U05MIO: "星野 澪",
  U06SORA: "朝霧 空",
  U07YUI: "橘 結衣",
  U08KAI: "水無瀬 海",
};
const authors = (...ids: string[]) =>
  ids.map((id) => ({ slack_user_id: id, name: people[id] }));

async function main() {
  if ((await repo.documentIdsActiveSince("")).length)
    throw new Error("既存の原稿があります。サンプルは空のDBにだけ作成できます");
  const samples = [
    { paper: crowd, by: authors("U01HANA", "U02TARO", "U03AOI") },
    {
      paper: cost,
      by: authors(
        "U04REN",
        "U05MIO",
        "U01HANA",
        "U06SORA",
        "U07YUI",
        "U08KAI",
        "U02TARO",
      ),
    },
    ...(fs.existsSync(JAPANESE_FONT)
      ? [
          {
            paper: disaster,
            by: authors("U01HANA", "U06SORA", "U07YUI", "U08KAI", "U02TARO"),
          },
        ]
      : []),
  ];
  for (const [index, { paper, by }] of samples.entries()) {
    const ts = `${1796000000 + index}.000100`;
    const { document, version } = await ingestPdf({
      buffer: await render(paper),
      filename: paper.filename,
      sender: by[0].slack_user_id,
      authors: by,
      slack: { channel: "C0SAMPLE", messageTs: ts },
    });
    // 見本なので、実在しないワークスペースのスレッドを指す
    await repo.setThreadUrl(
      version.id,
      `https://sample-lab.slack.com/archives/C0SAMPLE/p${ts.replace(".", "")}`,
    );
    console.log(`/d/${document.id}  ${document.title}`);
  }
}

await main();

process.exit(0);
