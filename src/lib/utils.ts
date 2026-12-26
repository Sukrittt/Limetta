import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

import { AccountType } from "@/types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Entry dates are calendar days: the database stores them as `date` and they
// travel as midnight UTC. Convert at the edge so the day never shifts with the
// viewer's time zone.
export const toEntryDate = (localDate: Date) =>
  new Date(
    Date.UTC(localDate.getFullYear(), localDate.getMonth(), localDate.getDate())
  );

export const fromEntryDate = (entryDate: Date | string) => {
  const date = new Date(entryDate);

  return new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
};

export const getInitialToAccount = (fromAccount: AccountType): AccountType => {
  if (fromAccount === "savings") return "investments";
  if (fromAccount === "investments") return "savings";

  return "savings";
};

export const createDownloadUrl = (blob: Blob, fileName: string) => {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");

  a.href = url;
  a.download = fileName;
  a.target = "_blank";

  document.body.appendChild(a);
  a.click();
  window.URL.revokeObjectURL(url);
};

export const getMaxSpendLimitForSavingAmount = (
  balance: number,
  entryAmount: number,
  initialEntryType: "payable" | "receivable"
) => {
  if (initialEntryType === "payable") {
    return balance + entryAmount;
  }

  return balance - entryAmount;
};

export const getTimeLeftInMonth = () => {
  const currentDate = new Date();
  const currentMonth = currentDate.getMonth() + 1;
  const currentYear = currentDate.getFullYear();
  const lastDayOfMonth = new Date(currentYear, currentMonth, 0);
  const daysLeft = lastDayOfMonth.getDate() - currentDate.getDate();

  if (daysLeft === 0) {
    const hoursLeft = 23 - currentDate.getHours();
    if (hoursLeft === 0) {
      const minutesLeft = 59 - currentDate.getMinutes();
      return `${minutesLeft} minutes left`;
    }
    return `${hoursLeft} hours left`;
  } else if (daysLeft === 1) {
    return `${daysLeft} day left`;
  }

  return `${daysLeft} days left`;
};
