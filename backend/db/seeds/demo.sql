-- Run in the local hospital project database. All identities are fictional.
SET NAMES latin1;
START TRANSACTION;

INSERT INTO zones (code,name) VALUES ('DEMO_ED','Demo Emergency Department')
ON DUPLICATE KEY UPDATE id=id;
SET @demo_zone=(SELECT id FROM zones WHERE code='DEMO_ED' FOR UPDATE);

-- Local synthetic accounts: password TriageDesk!2026 (bcrypt hashes).
INSERT INTO users (email,password_hash,role,created_at) VALUES
('triage@example.invalid','$2b$12$XhiMa6zzuEAv1fDuYqkOT.Rd7STp98M3y5.g6DLrxFOT4mgaO9bwG','TRIAGE_NURSE',NOW()),
('charge@example.invalid','$2b$12$XToOMwlBvIXz6nWOTFKdpuUl5VTKA.iLU9NPpF0dSD/SkH34eF1D6','CHARGE_NURSE',NOW()),
('doctor@example.invalid','$2b$12$QnGj2.RMpKrrH8Q92dy0.eovIVAkqNfqDsl17BketUnf4sQCMwxWi','DOCTOR',NOW())
ON DUPLICATE KEY UPDATE password_hash=IF(password_hash='!',VALUES(password_hash),password_hash);

INSERT INTO staff (user_id,full_name,staff_type,zone_id)
SELECT id, CASE role WHEN 'DOCTOR' THEN 'Demo Duty Doctor'
                     WHEN 'CHARGE_NURSE' THEN 'Demo Charge Nurse'
                     ELSE 'Demo Triage Nurse' END,
       IF(role='DOCTOR','DOCTOR','NURSE'), @demo_zone
FROM users WHERE email IN ('triage@example.invalid','charge@example.invalid','doctor@example.invalid')
ON DUPLICATE KEY UPDATE staff.id=staff.id;

INSERT INTO patients (full_name,date_of_birth,gender,created_at)
SELECT seed.full_name,seed.dob,'UNKNOWN',NOW()
FROM (SELECT 'Demo Patient Alpha' AS full_name, DATE('1996-01-01') AS dob
      UNION ALL SELECT 'Demo Patient Beta', DATE('1981-01-01')) AS seed
WHERE NOT EXISTS (SELECT 1 FROM patients p WHERE p.full_name=seed.full_name AND p.date_of_birth=seed.dob);
COMMIT;

SELECT id AS patient_id,full_name,TIMESTAMPDIFF(YEAR,date_of_birth,CURDATE()) AS age
FROM patients WHERE (full_name='Demo Patient Alpha' AND date_of_birth='1996-01-01')
                 OR (full_name='Demo Patient Beta' AND date_of_birth='1981-01-01');
