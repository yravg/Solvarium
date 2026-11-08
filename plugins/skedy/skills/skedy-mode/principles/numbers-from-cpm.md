# Numbers from CPM

**When:** a reply holds a date, a float, a critical path, a finish movement or a delay effect.

Every number comes from the engine (`solveCPM`) or a Skedy CLI command run in this session. You do not estimate a date from a chart or from memory.

Rules:
- Run the command, quote its output, name the data date and the calendar.
- Delay effect = max(0, delay minus total float on the path), checked by a CPM run with the delay inserted.
- A number you did not compute is labelled "assumed" with its source.
- If the engine and a person disagree, show both runs and the input that differs.
