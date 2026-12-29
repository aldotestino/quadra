import type { Checked } from "../../src/domain/Certificate.ts";
import { euroSigned } from "./figures.ts";

/** Whether an amount is the same on the certificate and in the payslips, in a few words. */
export const mark = ({ agrees, certified, payslips }: Checked["amounts"][number]) =>
  payslips === null
    ? "non c'è nelle buste paga"
    : agrees === null
      ? "solo in parte nelle buste paga"
      : agrees
        ? "torna"
        : `${euroSigned(Math.round((payslips - certified) * 100) / 100)} nelle buste paga`;
