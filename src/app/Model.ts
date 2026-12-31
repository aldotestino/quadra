import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Check, Measure, Pace, Unit } from "../domain/Analysis.ts";
import { Certificate } from "../domain/Certificate.ts";
import { Filed } from "../domain/Filed.ts";
import { Request, View } from "../domain/Control.ts";
import { DeelStatus, Fetched } from "../domain/Deel.ts";
import { Extraction } from "../domain/Pdf.ts";
import { Installed, Use } from "../domain/Plugin.ts";
import { Copy } from "../domain/Import.ts";
import { Glance, News, Subject } from "../domain/News.ts";
import { Regime } from "../domain/ForecastSpain.ts";
import { Country, Payslip } from "../domain/Payslip.ts";

/** How the PDF page fills its pane. "custom" keeps the chosen scale. */
export const Fit = Schema.Literals(["page", "width", "custom"]);

/** "system" follows the computer. */
export const ThemeChoice = Schema.Literals(["system", "light", "dark"]);
export type ThemeChoice = typeof ThemeChoice.Type;

/** Where the app is running. */
export const System = Schema.Struct({
  name: Schema.Literals(["mac", "windows"]),
  /** The full path of the `quadra` command. */
  command: Schema.String,
});

/** What was typed in the fields of each year, as the native side keeps it: the year, then
 * a field's name and its text. A field that is empty isn't there, nor a year without any. */
export const Typed = Schema.Record(Schema.String, Schema.Record(Schema.String, Schema.String));
export type Typed = typeof Typed.Type;

export const Settings = Schema.Struct({
  theme: ThemeChoice,
  autoSync: Schema.Boolean,
  notifications: Schema.Boolean,
  /** Whether the figures are hidden, and the things to check that were put away. A host
   * from before these two doesn't send them. */
  hideAmounts: Schema.optional(Schema.Boolean),
  dismissed: Schema.optional(Schema.Array(Schema.String)),
  /** What was written for each year's 730, when it was for the payslips of this folder. A
   * host from before doesn't send it either. */
  declared: Schema.optional(Typed),
  /** Neither does it send this one. */
  system: Schema.optional(System),
});
export type Settings = typeof Settings.Type;

/** AI assistants that the app can connect to its MCP server. */
export const AgentId = Schema.Literals(["claude", "codex", "opencode", "vscode"]);
export type AgentId = typeof AgentId.Type;
/** The ones installed on this computer. */
export const Agents = Schema.Array(Schema.Struct({ id: AgentId, connected: Schema.Boolean }));

/** A request to the native side, which runs each `id` once. */
export const Action = Schema.Struct({
  id: Schema.Number,
  type: Schema.Literals([
    "choose",
    "choose-folder",
    "import",
    "reveal",
    "open",
    "theme",
    "copy",
    "export",
    "deel-check",
    "deel-import",
    "auto-sync",
    "notifications",
    "hide-amounts",
    "dismissed",
    "declared",
    "plugin",
    "plugin-remove",
    "decline",
    "agents-check",
    "agent-connect",
    "update-check",
    "update-install",
    "notify",
    "widget",
  ]),
  path: Schema.optional(Schema.String),
  from: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  replace: Schema.optional(Schema.Boolean),
  theme: Schema.optional(ThemeChoice),
  text: Schema.optional(Schema.String),
  on: Schema.optional(Schema.Boolean),
  /** The things to check that were put away, to keep for next time. */
  texts: Schema.optional(Schema.Array(Schema.String)),
  /** What was written for each year's 730, to keep for next time, with the folder in `path`:
   * the native side gives it back only to a window on that folder's payslips. */
  years: Schema.optional(Typed),
  /** Started by the app: takes only payslips it never saw. */
  auto: Schema.optional(Schema.Boolean),
  news: Schema.optional(Schema.Array(News)),
  /** Null empties the widget. */
  glance: Schema.optional(Schema.NullOr(Glance)),
});
export type Action = typeof Action.Type;

export const Notice = Schema.Struct({
  tone: Schema.Literals(["good", "bad"]),
  text: Schema.String,
});
export type Notice = typeof Notice.Type;

/** A version newer than the one that is running. */
export const Release = Schema.Struct({ version: Schema.String, url: Schema.String });
/** What a check for updates found, or why it or an update failed. */
export const UpdateCheck = Schema.Struct({
  current: Schema.NullOr(Schema.String),
  /** Null when there's nothing newer. */
  found: Schema.NullOr(Release),
  error: Schema.NullOr(Schema.String),
});
export type UpdateCheck = typeof UpdateCheck.Type;

export const Controlled = Schema.Struct({ seq: Schema.Number, request: Request });

export const Plan = Schema.Struct({
  /** Whose rules apply. */
  country: Schema.NullOr(Country),
  ral: Schema.NullOr(Schema.String),
  /** The net of an average month that the salary should give. */
  net: Schema.NullOr(Schema.String),
  /** What the salary should cost the company in 12 months. */
  cost: Schema.NullOr(Schema.String),
  /** What the other country's job has in common with today's. Null is the salary. */
  keeps: Schema.NullOr(Schema.Literals(["net", "cost"])),
  /** What the employee pays to the pension fund, in percent. */
  fundRate: Schema.NullOr(Schema.String),
  /** The town, by the ID it has in `Places.ts`. */
  town: Schema.NullOr(Schema.String),
  /** What is being typed to look for a town. */
  search: Schema.NullOr(Schema.String),
  /** How Spain taxes the income. */
  regime: Schema.NullOr(Regime),
});
export type Plan = typeof Plan.Type;
export const NO_PLAN: Plan = {
  country: null,
  ral: null,
  net: null,
  cost: null,
  keeps: null,
  fundRate: null,
  town: null,
  search: null,
  regime: null,
};

/** The amounts that a year's 730 can be told, as typed. */
export const DeclaredAmount = Schema.Literals([
  "medical",
  "credits",
  "deductible",
  "foreignTax",
  "conventional",
]);
/** What the person's own 730 has and no employer knows, as typed. Null is nothing. */
export const Declaration = Schema.Struct({
  medical: Schema.NullOr(Schema.String),
  credits: Schema.NullOr(Schema.String),
  deductible: Schema.NullOr(Schema.String),
  /** Where the person was resident for tax, which a year with pay of two countries asks. */
  resident: Schema.NullOr(Country),
  /** The tax paid for good in the other country, when it isn't the payslips', and the
   * conventional pay of the work there, for who has one. */
  foreignTax: Schema.NullOr(Schema.String),
  conventional: Schema.NullOr(Schema.String),
});
export const NO_DECLARATION: typeof Declaration.Type = {
  medical: null,
  credits: null,
  deductible: null,
  resident: null,
  foreignTax: null,
  conventional: null,
};

export const NO_LINES = { search: "", chosen: null } as const;

export const Model = Schema.Struct({
  /** Null until the native side says, so the wrong colours never flash. */
  dark: Schema.NullOr(Schema.Boolean),
  system: System,
  theme: ThemeChoice,
  loaded: Schema.Boolean,
  folder: Schema.String,
  folderError: Schema.NullOr(Schema.String),
  payslips: Schema.Array(Payslip),
  problems: Schema.Array(Schema.String),
  /** What `problems` says, each with its PDF or its payslip. */
  checks: Schema.Array(Check),
  /** The things to check that were hidden, by their sentence. */
  dismissed: Schema.Array(Schema.String),
  /** Names of the folder's PDFs that aren't among the payslips. */
  ignored: Schema.Array(Schema.String),
  /** What the employers certify of each year: the folder's "Certificazione Unica" PDFs. */
  certificates: Schema.Array(Certificate),
  /** The real tax returns in the folder, one for a year. */
  filed: Schema.Array(Filed),
  /** Hashes of the folder's PDFs, payslips or not. */
  seen: Schema.Array(Schema.String),
  plugins: Schema.Struct({
    installed: Installed,
    /** What each one did when the folder was last read. */
    uses: Schema.Array(Use),
    /** Whether the folder is being read again, after turning one on or off. */
    reading: Schema.Boolean,
  }),
  view: View,
  /** What is typed to look for a line, and the line that was chosen. Null is the first. */
  lines: Schema.Struct({ search: Schema.String, chosen: Schema.NullOr(Schema.String) }),
  /** Whether every figure is written as dots, to show the app to someone. */
  hideAmounts: Schema.Boolean,
  /** The year whose recap is on screen. Null is the latest. */
  year: Schema.NullOr(Schema.Number),
  month: Schema.NullOr(Schema.String),
  compareWith: Schema.NullOr(Schema.String),
  /** Years whose months the sidebar lists. */
  openYears: Schema.Array(Schema.Number),
  /** Months in the overview's main chart: "all", "12" or a year. */
  span: Schema.String,
  /** What the overview's chart follows, and how. Null is everything, stacked. */
  measure: Schema.NullOr(Measure),
  pace: Pace,
  unit: Unit,
  /** The year whose totals are split by employer. Null puts the years side by side. */
  splitYear: Schema.NullOr(Schema.Number),
  /** What the forecast assumes, as typed. Null follows the payslips. */
  plan: Plan,
  /** What a year's 730 has on top, by the year of its income. */
  declared: Schema.Record(Schema.String, Declaration),
  /** Whether the comparison lists every line of the two payslips. */
  allLines: Schema.Boolean,
  /** The forecast month in detail. Null is the first. */
  ahead: Schema.NullOr(Schema.String),
  /** Index of the line highlighted in the PDF. */
  item: Schema.NullOr(Schema.Number),
  /** The PDF page being read, which follows the scrolling. */
  page: Schema.Number,
  /** The last page asked for. A new id scrolls to it. */
  jump: Schema.Struct({ id: Schema.Number, page: Schema.Number }),
  fit: Fit,
  /** Pixels per PDF point. The native side reports it when the page is fitted. */
  scale: Schema.Number,
  actions: Schema.Array(Action),
  nextAction: Schema.Number,
  /** Dropped PDFs whose month is already in the folder, waiting for a yes. */
  replacements: Schema.Array(Copy),
  notices: Schema.Array(Notice),
  /** The last text copied from the settings. */
  copied: Schema.NullOr(Schema.String),
  deel: Schema.Struct({
    /** Null until the first check. */
    status: Schema.NullOr(DeelStatus),
    checking: Schema.Boolean,
    importing: Schema.Boolean,
    /** What the last import found. */
    notice: Schema.NullOr(Notice),
    /** Whether to look for new payslips without being asked. */
    auto: Schema.Boolean,
    /** Whether to send notifications about what that finds. The native side obeys it. */
    notifications: Schema.Boolean,
    /** The time, in milliseconds, when it was last told. */
    now: Schema.NullOr(Schema.Number),
    /** When the last check that worked ended, and when the next one is due. */
    checkedAt: Schema.NullOr(Schema.Number),
    next: Schema.Number,
    /** Names of the files that a check is adding, to notify about. */
    arriving: Schema.Array(Schema.String),
  }),
  update: Schema.Struct({
    busy: Schema.NullOr(Schema.Literals(["checking", "installing"])),
    /** The version on offer. */
    found: Schema.NullOr(Release),
  }),
  /** Null until the first check. */
  agents: Schema.NullOr(Agents),
  /** The assistant being connected. */
  connecting: Schema.NullOr(AgentId),
  /** A command-line request that came before the payslips were read. */
  waiting: Schema.NullOr(Controlled),
  /** The payslip of a notification clicked before they were read. */
  clicked: Schema.NullOr(Subject),
  /** The last command-line request handled, and why it failed. */
  answered: Schema.Number,
  controlError: Schema.NullOr(Schema.String),
});
export type Model = typeof Model.Type;

export const initial: Model = {
  dark: null,
  system: { name: "mac", command: "/Applications/Quadra.app/Contents/Helpers/quadra" },
  theme: "system",
  loaded: false,
  folder: "",
  folderError: null,
  payslips: [],
  problems: [],
  checks: [],
  dismissed: [],
  ignored: [],
  certificates: [],
  filed: [],
  seen: [],
  plugins: { installed: [], uses: [], reading: false },
  view: "overview",
  lines: NO_LINES,
  hideAmounts: false,
  year: null,
  month: null,
  compareWith: null,
  openYears: [],
  span: "all",
  measure: null,
  pace: "month",
  unit: "euro",
  splitYear: null,
  plan: NO_PLAN,
  declared: {},
  allLines: false,
  ahead: null,
  item: null,
  page: 0,
  jump: { id: 0, page: 0 },
  fit: "page",
  scale: 1,
  actions: [],
  nextAction: 1,
  replacements: [],
  notices: [],
  copied: null,
  deel: {
    status: null,
    checking: false,
    importing: false,
    notice: null,
    auto: false,
    notifications: true,
    now: null,
    checkedAt: null,
    next: 0,
    arriving: [],
  },
  update: { busy: null, found: null },
  agents: null,
  connecting: null,
  waiting: null,
  clicked: null,
  answered: 0,
  controlError: null,
};

export const LoadedLibrary = Schema.Struct({
  ...Extraction.fields,
  folder: Schema.String,
  error: Schema.NullOr(Schema.String),
});
export const DeelImport = Schema.Struct({
  fetched: Schema.NullOr(Fetched),
  error: Schema.NullOr(Schema.String),
  /** Whether it will keep failing until the person does something. */
  lasting: Schema.Boolean,
  auto: Schema.Boolean,
  /** When it ended. */
  at: Schema.Number,
});
export type DeelImport = typeof DeelImport.Type;
export const FinishedAction = Schema.Struct({
  id: Schema.Number,
  error: Schema.NullOr(Schema.String),
});

export const Message = UiSchema.TaggedEnum({
  // From the native side.
  ChangedAppearance: { dark: Schema.Boolean },
  LoadedSettings: Settings.fields,
  LoadedLibrary: LoadedLibrary.fields,
  OfferedFiles: Extraction.fields,
  LoadedDeel: DeelStatus.fields,
  FetchedFromDeel: DeelImport.fields,
  FinishedAction: FinishedAction.fields,
  FoundAgents: { agents: Agents },
  FoundPlugins: { installed: Installed },
  FinishedUpdate: UpdateCheck.fields,
  ToldTime: { now: Schema.Number },
  Controlled: Controlled.fields,
  /** Clicked a notification, about a payslip or not. */
  OpenedNews: { about: Schema.NullOr(Subject) },
  FailedEvent: { error: Schema.String },
  // From the person.
  ChoseView: { view: View },
  ToggledYear: { year: Schema.Number },
  ChoseYear: { year: Schema.Number },
  ChoseMonth: { key: Schema.String },
  SteppedMonth: { by: Schema.Number },
  SteppedComparison: { by: Schema.Number },
  ComparedYearAgo: {},
  ChoseSpan: { span: Schema.String },
  ChoseMeasure: { measure: Schema.NullOr(Measure) },
  ChosePace: { pace: Pace },
  ChoseUnit: { unit: Unit },
  SplitYear: { year: Schema.NullOr(Schema.Number) },
  ChoseCountry: { country: Country },
  EditedSalary: { text: Schema.String },
  EditedNet: { text: Schema.String },
  EditedCost: { text: Schema.String },
  ChoseKeeps: { keeps: Plan.fields.keeps },
  EditedFundRate: { text: Schema.String },
  EditedDeclaration: {
    year: Schema.Number,
    field: DeclaredAmount,
    text: Schema.String,
  },
  ChoseResidence: { year: Schema.Number, country: Country },
  SteppedPlan: { field: Schema.Literals(["ral", "net", "cost", "fundRate"]), by: Schema.Number },
  SearchedTown: { text: Schema.String },
  ChoseTown: { id: Schema.String },
  ChoseRegime: { regime: Regime },
  ClearedPlan: {},
  ChoseAhead: { key: Schema.String },
  SearchedLines: { text: Schema.String },
  ChoseLine: { key: Schema.String },
  /** A payslip's PDF, on one of its lines. */
  OpenedEntry: { key: Schema.String, index: Schema.Number },
  ExportedLines: {},
  ToggledLines: {},
  ChoseTheme: { theme: ThemeChoice },
  ChoseItem: { index: Schema.Number },
  ReachedPage: { page: Schema.Number },
  TurnedPage: { by: Schema.Number },
  ChoseFit: { fit: Fit },
  Scaled: { scale: Schema.Number },
  /** To the next or previous step. */
  Zoomed: { by: Schema.Number },
  Pinched: { delta: Schema.Number },
  CheckedDeel: {},
  ImportedFromDeel: {},
  ConnectedAgent: { id: AgentId },
  ChoseAutoSync: { on: Schema.Boolean },
  ChoseNotifications: { on: Schema.Boolean },
  SwitchedPlugin: { file: Schema.String, on: Schema.Boolean },
  RemovedPlugin: { file: Schema.String },
  OpenedNodeSite: {},
  CopiedText: { text: Schema.String },
  RequestedFiles: {},
  RequestedFolder: {},
  ConfirmedReplacements: {},
  CancelledReplacements: {},
  ToggledAmounts: {},
  DismissedNotices: {},
  DismissedChecks: {},
  RestoredChecks: {},
  RevealedFile: {},
  OpenedFile: {},
  /** A certificate's PDF, by its name in the folder. */
  OpenedCertificate: { file: Schema.String },
  OpenedFolder: {},
  CheckedUpdate: {},
  ConfirmedUpdate: {},
  DismissedUpdate: {},
  OpenedRelease: {},
});
export type Message = typeof Message.Type;
