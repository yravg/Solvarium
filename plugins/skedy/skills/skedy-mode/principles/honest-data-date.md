# Honest data date

**When:** an update, a progress row, a forecast or a variance is built.

The data date is the status date. Everything finished is before it, everything open is forecast after it, and the forecast is not hidden behind actuals.

Rules:
- Set the data date from the status source, not from today.
- Actual dates come from the field. Never back-fill an actual to make a variance look better.
- Out-of-sequence progress is reported and kept, with the logic mode named (retained logic or progress override).
- Compare each period to the baseline and to the last period, and say which.
