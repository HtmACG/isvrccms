-- 仅从第二阶段升级时执行一次。先检查同名或等效索引。
ALTER TABLE messages ADD INDEX idx_messages_visible (conversation_id, status, id);
ALTER TABLE cert_applications ADD INDEX idx_cert_user_status (user_id, status);
ALTER TABLE media_files ADD INDEX idx_media_user (user_id);
