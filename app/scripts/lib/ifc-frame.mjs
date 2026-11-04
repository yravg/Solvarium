// Synthetic one-storey IFC frame (site, building, storey, wall with an extruded body, a property set and a quantity set) in
// IFC2X3, IFC4 or IFC4X3. Built here, no client data. Used by test-bim-engine and test-f187-ui.
// { more: true } adds Wall B 5 m further along y (same body), a wall type 'Basic Wall 200' for both walls and an IfcSystem
// 'Partition system' holding Wall A: the Building Explorer's Elements, Spatial Structure and Systems tabs then have real branches.
export const frame = (schema, { more = false } = {}) => {
  const two = schema === 'IFC2X3';
  const wallLine = (n, guid, name, plc, shape) => two ? `#${n}=IFCWALL('${guid}',$,'${name}',$,$,#${plc},#${shape},$);` : `#${n}=IFCWALL('${guid}',$,'${name}',$,$,#${plc},#${shape},$,.STANDARD.);`;
  const qlen = two ? "#52=IFCQUANTITYLENGTH('Length',$,$,4.);" : "#52=IFCQUANTITYLENGTH('Length',$,$,4.,$);";
  const extra = more ? [
    "#42=IFCLOCALPLACEMENT(#15,#43);", "#43=IFCAXIS2PLACEMENT3D(#44,$,$);", "#44=IFCCARTESIANPOINT((0.,5.,0.));", "#46=IFCPRODUCTDEFINITIONSHAPE($,$,(#37));",
    wallLine(45, '3P2Fr$t4X7Zf8NOew3FLOH', 'Wall B', 42, 46),
    "#60=IFCWALLTYPE('0cVlhH2Yf2hP3S7I8D3Hyh',$,'Basic Wall 200',$,$,$,$,$,$,.STANDARD.);", "#61=IFCRELDEFINESBYTYPE('1cVlhH2Yf2hP3S7I8D3Hyi',$,$,$,(#40,#45),#60);",
    "#62=IFCSYSTEM('2cVlhH2Yf2hP3S7I8D3Hyj',$,'Partition system',$,$);", "#63=IFCRELASSIGNSTOGROUP('3cVlhH2Yf2hP3S7I8D3Hyk',$,$,$,(#40),$,#62);",
  ] : [];
  return ["ISO-10303-21;", "HEADER;", "FILE_DESCRIPTION(('synthetic'),'2;1');", "FILE_NAME('frame.ifc','2026-11-04T00:00:00',(''),(''),'','','');", `FILE_SCHEMA(('${schema}'));`, "ENDSEC;", "DATA;",
    "#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);", "#2=IFCUNITASSIGNMENT((#1));",
    "#3=IFCCARTESIANPOINT((0.,0.,0.));", "#4=IFCDIRECTION((0.,0.,1.));", "#5=IFCDIRECTION((1.,0.,0.));", "#6=IFCAXIS2PLACEMENT3D(#3,#4,#5);",
    "#7=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#6,$);",
    "#10=IFCPROJECT('0YvctVUKr0kugbFTf53O9L',$,'Synthetic project',$,$,$,$,(#7),#2);",
    "#11=IFCLOCALPLACEMENT($,#6);", "#12=IFCSITE('1cwlDi_hLEvPsClAelBNnz',$,'Site',$,$,#11,$,$,.ELEMENT.,$,$,$,$,$);",
    "#13=IFCLOCALPLACEMENT(#11,#6);", "#14=IFCBUILDING('2FCZDorxHDT8NI01kdXi8P',$,'Building',$,$,#13,$,$,.ELEMENT.,$,$,$);",
    "#15=IFCLOCALPLACEMENT(#13,#6);", "#16=IFCBUILDINGSTOREY('0w984V0GL6yR4z75YWgVfX',$,'Level 1',$,$,#15,$,$,.ELEMENT.,0.);",
    "#20=IFCRELAGGREGATES('3MkZ1lJ$H0Ix5AjMZT5Hta',$,$,$,#10,(#12));", "#21=IFCRELAGGREGATES('0aVlhH2Yf2hP3S7I8D3Hya',$,$,$,#12,(#14));", "#22=IFCRELAGGREGATES('1aVlhH2Yf2hP3S7I8D3Hyb',$,$,$,#14,(#16));",
    "#31=IFCLOCALPLACEMENT(#15,#6);",
    "#32=IFCAXIS2PLACEMENT2D(#33,$);", "#33=IFCCARTESIANPOINT((2.,0.1));", "#34=IFCRECTANGLEPROFILEDEF(.AREA.,$,#32,4.,0.2);",
    "#35=IFCEXTRUDEDAREASOLID(#34,#6,#4,3.);", "#37=IFCSHAPEREPRESENTATION(#7,'Body','SweptSolid',(#35));", "#36=IFCPRODUCTDEFINITIONSHAPE($,$,(#37));",
    wallLine(40, '2O2Fr$t4X7Zf8NOew3FLOH', 'Wall A', 31, 36), `#41=IFCRELCONTAINEDINSPATIALSTRUCTURE('2aVlhH2Yf2hP3S7I8D3Hyc',$,$,$,(${more ? '#40,#45' : '#40'}),#16);`,
    ...extra,
    "#50=IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL('REI60'),$);", "#51=IFCPROPERTYSET('3aVlhH2Yf2hP3S7I8D3Hyd',$,'Pset_WallCommon',$,(#50));",
    qlen, "#53=IFCQUANTITYVOLUME('NetVolume',$,$,2.4);", "#54=IFCELEMENTQUANTITY('1bVlhH2Yf2hP3S7I8D3Hye',$,'Qto_WallBaseQuantities',$,$,(#52,#53));",
    "#55=IFCRELDEFINESBYPROPERTIES('0bVlhH2Yf2hP3S7I8D3Hyf',$,$,$,(#40),#51);", "#56=IFCRELDEFINESBYPROPERTIES('2bVlhH2Yf2hP3S7I8D3Hyg',$,$,$,(#40),#54);",
    "ENDSEC;", "END-ISO-10303-21;"].join('\n');
};
