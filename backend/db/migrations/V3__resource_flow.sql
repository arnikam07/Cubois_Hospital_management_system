-- V3__resource_flow.sql (owner: Module 2)
CREATE TABLE beds (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  zone_id BIGINT NOT NULL,
  code VARCHAR(20) NOT NULL,
  state ENUM('AVAILABLE','RESERVED','OCCUPIED','CLEANING','BLOCKED') NOT NULL DEFAULT 'AVAILABLE',
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uk_bed_code (zone_id, code),
  INDEX idx_bed_state (zone_id, state),
  CONSTRAINT fk_bed_zone FOREIGN KEY (zone_id) REFERENCES zones(id)
) ENGINE=InnoDB;

CREATE TABLE bed_events (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  bed_id BIGINT NOT NULL,
  from_state ENUM('AVAILABLE','RESERVED','OCCUPIED','CLEANING','BLOCKED') NULL,
  to_state ENUM('AVAILABLE','RESERVED','OCCUPIED','CLEANING','BLOCKED') NOT NULL,
  changed_by_user_id BIGINT NOT NULL,
  changed_at DATETIME NOT NULL,
  INDEX idx_bed_events (bed_id, changed_at),
  CONSTRAINT fk_bedevent_bed FOREIGN KEY (bed_id) REFERENCES beds(id),
  CONSTRAINT fk_bedevent_user FOREIGN KEY (changed_by_user_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE bed_assignments (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  bed_id BIGINT NOT NULL,
  visit_id BIGINT NOT NULL,
  assigned_by_user_id BIGINT NOT NULL,
  assigned_at DATETIME NOT NULL,
  released_at DATETIME NULL,
  -- set to 1 while active, NULL when released; UNIQUE allows many NULLs
  bed_active TINYINT NULL,
  visit_active TINYINT NULL,
  UNIQUE KEY uk_one_active_per_bed (bed_id, bed_active),
  UNIQUE KEY uk_one_active_per_visit (visit_id, visit_active),
  CONSTRAINT fk_ba_bed FOREIGN KEY (bed_id) REFERENCES beds(id),
  CONSTRAINT fk_ba_visit FOREIGN KEY (visit_id) REFERENCES visits(id),
  CONSTRAINT fk_ba_user FOREIGN KEY (assigned_by_user_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE clinician_assignments (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  staff_id BIGINT NOT NULL,
  visit_id BIGINT NOT NULL,
  assigned_by_user_id BIGINT NOT NULL,
  assigned_at DATETIME NOT NULL,
  released_at DATETIME NULL,
  visit_active TINYINT NULL,
  UNIQUE KEY uk_one_clinician_per_visit (visit_id, visit_active),
  INDEX idx_clin_staff (staff_id, released_at),
  CONSTRAINT fk_ca_staff FOREIGN KEY (staff_id) REFERENCES staff(id),
  CONSTRAINT fk_ca_visit FOREIGN KEY (visit_id) REFERENCES visits(id),
  CONSTRAINT fk_ca_user FOREIGN KEY (assigned_by_user_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE ambulance_prealerts (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  visit_id BIGINT NULL,
  reserved_bed_id BIGINT NULL,
  eta_at DATETIME NOT NULL,
  status ENUM('PENDING','ARRIVED','CANCELLED') NOT NULL,
  vitals_payload TEXT NULL,
  received_at DATETIME NOT NULL,
  CONSTRAINT fk_prealert_visit FOREIGN KEY (visit_id) REFERENCES visits(id),
  CONSTRAINT fk_prealert_bed FOREIGN KEY (reserved_bed_id) REFERENCES beds(id)
) ENGINE=InnoDB;

CREATE TABLE dispositions (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  visit_id BIGINT NOT NULL,
  decision ENUM('ADMIT_WARD','ADMIT_ICU','TRANSFER_OUT','DISCHARGE','LEFT_WITHOUT_BEING_SEEN') NOT NULL,
  destination VARCHAR(100) NULL,
  decided_by_user_id BIGINT NOT NULL,
  decided_at DATETIME NOT NULL,
  confirmed_at DATETIME NULL,
  CONSTRAINT fk_disp_visit FOREIGN KEY (visit_id) REFERENCES visits(id),
  CONSTRAINT fk_disp_user FOREIGN KEY (decided_by_user_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE handovers (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  zone_id BIGINT NOT NULL,
  outgoing_staff_id BIGINT NOT NULL,
  incoming_staff_id BIGINT NOT NULL,
  snapshot TEXT NOT NULL,
  created_at DATETIME NOT NULL,
  confirmed_at DATETIME NULL,
  CONSTRAINT fk_handover_zone FOREIGN KEY (zone_id) REFERENCES zones(id),
  CONSTRAINT fk_handover_out FOREIGN KEY (outgoing_staff_id) REFERENCES staff(id),
  CONSTRAINT fk_handover_in FOREIGN KEY (incoming_staff_id) REFERENCES staff(id)
) ENGINE=InnoDB;

CREATE TABLE hourly_arrival_stats (
  zone_id BIGINT NOT NULL,
  day_of_week TINYINT NOT NULL,
  hour_of_day TINYINT NOT NULL,
  avg_arrivals DECIMAL(6,2) NOT NULL,
  sample_weeks INT NOT NULL,
  PRIMARY KEY (zone_id, day_of_week, hour_of_day),
  CONSTRAINT fk_arrival_zone FOREIGN KEY (zone_id) REFERENCES zones(id)
) ENGINE=InnoDB;