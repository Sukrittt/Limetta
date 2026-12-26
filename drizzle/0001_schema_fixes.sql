ALTER TABLE "account" ALTER COLUMN "refresh_token" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "account" ALTER COLUMN "access_token" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "account" ALTER COLUMN "scope" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "account" ALTER COLUMN "session_state" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "user" ALTER COLUMN "image" SET DATA TYPE text;--> statement-breakpoint
CREATE INDEX "books_userId_idx" ON "books" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "dues_userId_idx" ON "dues" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "investments_userId_idx" ON "investments" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "miscellaneous_userId_idx" ON "miscellaneous" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "needs_bookId_idx" ON "needs" USING btree ("bookId");--> statement-breakpoint
CREATE INDEX "savings_userId_idx" ON "savings" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "wants_bookId_idx" ON "wants" USING btree ("bookId");