import sys, openpyxl, docx, pptx
from pptx.util import Inches
out=sys.argv[1]
# xlsx: synthetic schedule, 5000 rows, 6 formula columns, one deliberate #DIV/0!
wb=openpyxl.Workbook(); ws=wb.active; ws.title="Plan"
ws.append(["id","dur","start","finish","cum","flag","lookup"])
for i in range(2,5002):
    ws.append([i-1,(i*7)%13+1,f"=IF(A{i}=1,0,D{i-1})",f"=C{i}+B{i}",f"=SUM(B$2:B{i})",f'=IF(D{i}>E{i}/2,"late","ok")',f"=VLOOKUP(MOD(A{i},50)+1,A$2:B$5001,2,FALSE)"])
ws["I1"]="=B2/0"; ws["I2"]="=SUMPRODUCT(B2:B5001,A2:A5001)"; ws["I3"]="=AVERAGE(D2:D5001)"
wb.save(f"{out}/plan.xlsx")
# docx: ~30 pages of text and a 200-row table
d=docx.Document(); d.add_heading("Schedule narrative",0)
for k in range(120): d.add_paragraph(f"Section {k}. "+("The critical path runs through the structural works and the façade package. "*8))
t=d.add_table(rows=1,cols=4); t.style="Table Grid"
for r in range(200):
    c=t.add_row().cells; c[0].text=str(r); c[1].text=f"Activity {r}"; c[2].text=str(r%13+1); c[3].text="ok"
d.save(f"{out}/narrative.docx")
# pptx: 20 slides, title + bullets + small table
p=pptx.Presentation()
for s in range(20):
    sl=p.slides.add_slide(p.slide_layouts[1]); sl.shapes.title.text=f"Slide {s+1}: progress"
    tf=sl.placeholders[1].text_frame; tf.text="Planned 62%, actual 58%"
    for b in ("Float erosion on zone B","Two resources overloaded","Milestone M4 at risk"): tf.add_paragraph().text=b
    tb=sl.shapes.add_table(4,3,Inches(5),Inches(4.5),Inches(4),Inches(1.5)).table
    for r in range(4):
        for c in range(3): tb.cell(r,c).text=f"{r}.{c}"
p.save(f"{out}/deck.pptx")
print("ok")
