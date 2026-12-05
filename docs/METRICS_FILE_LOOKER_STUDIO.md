# NHSC Metrics file and Looker Studio

The workbook writes a separate spreadsheet, **NHSC Metrics**, every night at 2 AM
(`99zzo_metrics_file.gs`). Every tab has one frozen header row and nothing under it,
so Looker Studio can read each tab as a table.

## First time

1. Sync the code from GitHub into the Apps Script editor as usual.
2. In the workbook, as the account that owns the triggers: **Admin ▸ Triggers ▸ Check Triggers**.
   That adds the nightly 2 AM job (`writeMetricsFileNightly`) beside the others.
3. **Settings & Fixes ▸ 📊 Update the NHSC Metrics File Now.** The first run makes the
   file in the workbook's Drive folder and shows its link. After that it rewrites
   itself every night; the menu item only catches it up sooner.

No new permissions: it uses the Sheets and Drive access the workbook already has.

## The tabs

| Tab | One row per | Use it for |
|---|---|---|
| Summary | period × building | All time, this fiscal year, last 12 months, this month so far |
| Monthly | month × building, plus an All buildings row | Trends, including typed paper months |
| Programs | program × building | Which programs draw people; aliases merged |
| Upcoming | future month × building | What is scheduled and signed up |
| Sessions | held session | Looker: sessions held, attendance coverage |
| Visits | registration at a held session | Looker: people, new people, attendance |
| Manual_Entry | typed month × building | Caroline's paper or CoPilot totals before Sep 3, 2026 |
| About | — | What each tab and rule means |

**Manual_Entry is the only tab to type in.** Month like `2026-08`, the building, then any of
Sessions_Held, Attended, Unique_People, Meals_Served, Volunteer_Hours. A typed number replaces
the counted one for that month and building. The nightly job reads this tab and never changes it.

## Looker Studio, step by step

These need your own Google account; nothing here is set up for you.

1. Go to lookerstudio.google.com ▸ **Create ▸ Report**.
2. **Add data ▸ Google Sheets ▸ NHSC Metrics ▸ Visits**, with "Use first row as headers" on.
   Then **Add data** again for **Sessions** and **Monthly** (Summary and Programs too if you
   want their tables as they are).
3. In **Resource ▸ Manage added data sources**, edit each one and check the types:
   `Date` is Date, `Month` is Date (Year Month), the 1/0 columns are Number with SUM.
4. Add these calculated fields (**Edit ▸ Add a field**):
   - Visits: `People` = `COUNT_DISTINCT(Person_ID)`
   - Visits: `New people` = `COUNT_DISTINCT(CASE WHEN First_Visit = 1 THEN Person_ID ELSE NULL END)`
   - Visits: `Attendance rate` = `SUM(Attended) / SUM(Attendance_Taken)` (format as percent)
   - Sessions: `Sessions held` = `SUM(CASE WHEN Kind = "Program" THEN 1 ELSE 0 END)`
   - Sessions: `Sessions with attendance` = `SUM(Attendance_Taken)`
5. Make four pages (**Page ▸ New page**): **Overview, Buildings, Programs, Attendance**.
6. On Overview add a **Date range control** and a **Drop-down list** control on `Building`.
   Right-click each ▸ **Make report-level**, so they sit on every page. If a chart from another
   data source ignores the building filter, add a Building drop-down for that source on its page.
7. Fill the pages:
   - **Overview:** scorecards for People, New people and Record Count (registrations) from
     Visits; Sessions held and Attendance rate from Sessions; a time series of People by Month
     from Visits.
   - **Buildings:** bar charts by Building: People and Record Count (Visits), Sessions held (Sessions).
   - **Programs:** a table from Visits: Program, Building, Record Count, People, Attendance rate,
     sorted by Record Count.
   - **Attendance:** scorecards Sessions held and Sessions with attendance (how much was
     tracked), then a table from Sessions filtered to `Attendance_Taken = 1`: Date, Program,
     Building, Registered, Attended.
8. For a long-run chart that includes typed paper months, use **Monthly** with a filter
   `Building ≠ All buildings` and SUM of Attended or Sessions_Held by Month.

Looker reads "not tracked" as blank, which is what it means. People are counted from Visits
with COUNT_DISTINCT, so a person is one person however many months or buildings they came to.
Keep the data sources on the owner's credentials (the default) so nobody else needs access to
the file.
