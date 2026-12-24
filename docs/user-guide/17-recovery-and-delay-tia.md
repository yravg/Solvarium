# Recovery and Delay Analysis (TIA)

## Goal: Can we recover time, and what if delivery slips?

At the 12 June review, pump handover is forecast for **30 June** against a **26 June** commitment. The crew proposes overtime. The supplier also warns that delivery could take two extra days. Test these questions separately against the same weekly update so you can explain each result.

<img src="images/guide-08-recovery-and-delay-tia.webp" alt="What-If Recovery & Delay Impact (F219) showing Recovery Lab and Delay Impact (TIA) tabs with Discard and Apply to Schedule">

## Test one day of overtime

1. In **F219 → Recovery Lab**, select pump installation as the **Target Activity**. This example assumes installation is still ahead and takes more than one day.
2. Set **Crash days** to 1 and enable **Crash Duration** only. Compare **Current Finish** with **What-If Finish**. Check **Crew Peak** and **Est. Cost Delta** against available labour and actual overtime rates.
3. Record the result and choose **Discard** before testing the supplier warning. **Apply to Schedule** changes the working plan. Use it only for an agreed change.

A shorter installation may leave the project finish unchanged if another chain of work finishes later. Do not promise an earlier pump handover from the project finish alone.

## Test the delivery warning

In **Delay Impact (TIA)**, enter event **DEL-01**, description **Late pump delivery**, duration **2** days. Select only pump installation under **Impacted Activities**. Choose **FS** (finish-to-start) and zero lag: installation must wait for the event to finish.

Compare **Pre-Event** and **Post-Event** for pump handover in the milestone table, then check **Project Finish Impact** separately. If handover moves from 30 June to 2 July, the event adds two calendar days in this scenario. The four days already forecast late are not part of that impact.

Use **Copy for Excel** to retain the comparison. Leave **Keep Event in Schedule** alone while delivery is unconfirmed. This test models a dependency; it does not establish responsibility or entitlement to an extension of time.

## Common problems

**The project finish does not move.** Check the pump handover row first. Another work package may drive project completion even if pump installation slips. Confirm the event is linked to installation, not to an unrelated task.
