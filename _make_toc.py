from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT, WD_TAB_LEADER
from docx.enum.section import WD_SECTION
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

out = r'D:\p1\MCA Project\AI_Bus_Project_Table_of_Contents.docx'
doc = Document()
sec = doc.sections[0]
sec.page_width, sec.page_height = Inches(8.5), Inches(11)
sec.top_margin = Inches(.65); sec.bottom_margin = Inches(.65)
sec.left_margin = Inches(.78); sec.right_margin = Inches(.78)

normal = doc.styles['Normal']
normal.font.name = 'Aptos'; normal.font.size = Pt(10.5); normal.font.color.rgb = RGBColor(35, 43, 55)
normal.paragraph_format.space_after = Pt(3)
normal.paragraph_format.line_spacing = 1.04

p = doc.add_paragraph()
p.style = doc.styles['Title']
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
p.paragraph_format.space_after = Pt(16)
r = p.add_run('TABLE OF CONTENTS')
r.font.name = 'Aptos Display'; r.font.size = Pt(21); r.bold = True; r.font.color.rgb = RGBColor(0,0,0)

chapters = [
('6. TABLE OF CONTENTS','6',[]),
('7. CHAPTER 1 – INTRODUCTION','7',[
'1.1 Introduction','1.2 Background of the Project','1.3 Problem Statement','1.4 Objectives of the Project','1.5 Scope of the Project','1.6 Overview of the Project','1.7 Organization of the Report']),
('8. CHAPTER 2 – SYSTEM SPECIFICATION','8',[
'2.1 Introduction','2.2 Hardware Requirements','2.3 Software Requirements','2.4 Technologies Used','2.5 Frontend Technologies','2.6 Backend Technologies','2.7 Database Requirements','2.8 Machine Learning Requirements']),
('9. CHAPTER 3 – SYSTEM ANALYSIS','9',[
'3.1 Introduction','3.2 Existing System','3.3 Disadvantages of Existing System','3.4 Proposed System','3.5 Advantages of Proposed System','3.6 Feasibility Study','3.6.1 Technical Feasibility','3.6.2 Economic Feasibility','3.6.3 Operational Feasibility','3.7 Functional Requirements','3.8 Non-Functional Requirements','3.9 System Modules']),
('10. CHAPTER 4 – SYSTEM DESIGN AND UML','10',[
'4.1 Introduction','4.2 System Architecture','4.3 System Flow Diagram','4.4 Data Flow Diagram (DFD)','4.5 Use Case Diagram','4.6 Class Diagram','4.7 Sequence Diagram','4.8 Activity Diagram','4.9 Entity Relationship Diagram (ER Diagram)','4.10 Database Design','4.11 User Interface Design']),
('11. CHAPTER 5 – IMPLEMENTATION','11',[
'5.1 Introduction','5.2 Project Development Environment','5.3 Frontend Implementation','5.4 Backend Implementation','5.5 User Registration and Login','5.6 Bus Information Management','5.7 Bus Arrival Prediction Using Random Forest','5.8 MySQL Database Integration','5.9 Live Bus Tracking Using Leaflet','5.10 Passenger Booking Management','5.11 Implementation of Other Features']),
('12. CHAPTER 6 – TESTING AND RESULTS','12',[
'6.1 Introduction','6.2 Software Testing','6.3 Unit Testing','6.4 Integration Testing','6.5 System Testing','6.6 Functional Testing','6.7 Test Cases','6.8 Test Results','6.9 Output Analysis','6.10 Performance Evaluation']),
('13. CHAPTER 7 – CONCLUSION AND FUTURE ENHANCEMENT','13',[
'7.1 Conclusion','7.2 Project Achievements','7.3 Limitations','7.4 Future Enhancements']),
('14. BIBLIOGRAPHY','14',['14.1 Books','14.2 Research Papers','14.3 Websites and References']),
('15. SOURCE CODE','15',['15.1 Python Source Code','15.2 Flask Backend Code','15.3 Machine Learning Code','15.4 HTML Code','15.5 CSS Code','15.6 JavaScript Code','15.7 MySQL Database Queries']),
('16. PROJECT SCREENSHOTS','16',['16.1 Login Page','16.2 Registration Page','16.3 Main Dashboard','16.4 Bus Search Page','16.5 Bus Information Page','16.6 Live Bus Tracking Page','16.7 Arrival Prediction Page','16.8 AI Assistant Page','16.9 Passenger Booking Page','16.10 Booking Confirmation Page','16.11 My Bookings Page','16.12 Reports Page'])]

usable = sec.page_width - sec.left_margin - sec.right_margin
for title, page, items in chapters:
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(7)
    p.paragraph_format.space_after = Pt(2.5)
    p.paragraph_format.keep_with_next = bool(items)
    p.paragraph_format.tab_stops.add_tab_stop(usable, WD_TAB_ALIGNMENT.RIGHT, WD_TAB_LEADER.DOTS)
    run=p.add_run(title); run.bold=True; run.font.name='Aptos'; run.font.size=Pt(11); run.font.color.rgb=RGBColor(0,0,0)
    p.add_run('\t'+page)
    for item in items:
        sp = doc.add_paragraph()
        sp.paragraph_format.left_indent = Inches(.28 if item.count('.') < 2 else .58)
        sp.paragraph_format.first_line_indent = Inches(0)
        sp.paragraph_format.space_after = Pt(1.5)
        sp.paragraph_format.line_spacing=1.0
        sp.add_run(item)

# Prevent accidental orphaning of short entries.
for p in doc.paragraphs:
    p.paragraph_format.widow_control = True

doc.core_properties.title = 'AI Bus Project Table of Contents'
doc.core_properties.subject = 'Project report table of contents'
doc.save(out)
print(out)
