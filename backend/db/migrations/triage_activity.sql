-- Additive Module 1 event history for the existing hospital schema.
CREATE TABLE IF NOT EXISTS triage_activity (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  visit_id BIGINT NOT NULL,
  actor VARCHAR(64) NOT NULL,
  at_ms BIGINT NOT NULL,
  kind VARCHAR(40) NOT NULL,
  reason VARCHAR(500) NOT NULL,
  payload TEXT NOT NULL,
  INDEX idx_activity_visit (visit_id, id),
  FOREIGN KEY (visit_id) REFERENCES visits(id)
) ENGINE=InnoDB;
CREATE TRIGGER triage_activity_no_update BEFORE UPDATE ON triage_activity
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Append only';
CREATE TRIGGER triage_activity_no_delete BEFORE DELETE ON triage_activity
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Append only';
