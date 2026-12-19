"""API integration tests for health, tickets, bookings, and customers endpoints."""

from __future__ import annotations

from fastapi.testclient import TestClient


def test_health_endpoint_ok_and_no_credentials_exposed(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    payload = response.json()

    assert payload["status"] == "ok"
    assert payload["mode"] in {"live", "demo"}
    assert payload["database"]["connected"] is True
    assert payload["database"]["dialect"] in {"postgresql", "sqlite"}

    raw_body = response.text.lower()
    assert "password" not in raw_body
    assert "postgresql://" not in raw_body
    assert "psycopg2://" not in raw_body


def test_list_tickets_pagination_and_filters(client: TestClient) -> None:
    # Page 1
    resp1 = client.get("/api/tickets?page=1&page_size=5")
    assert resp1.status_code == 200
    body1 = resp1.json()
    assert len(body1["items"]) == 5
    assert body1["pagination"]["page"] == 1
    assert body1["pagination"]["page_size"] == 5
    assert body1["pagination"]["total"] >= 15
    assert body1["pagination"]["has_next"] is True
    assert body1["pagination"]["has_prev"] is False

    # Page 2 should have distinct tickets
    resp2 = client.get("/api/tickets?page=2&page_size=5")
    assert resp2.status_code == 200
    body2 = resp2.json()
    assert len(body2["items"]) == 5
    assert body2["pagination"]["has_prev"] is True

    ids_page_1 = {item["id"] for item in body1["items"]}
    ids_page_2 = {item["id"] for item in body2["items"]}
    assert ids_page_1.isdisjoint(ids_page_2)

    # Filter by status & priority
    filtered = client.get("/api/tickets?status=Escalated&priority=Critical")
    assert filtered.status_code == 200
    f_body = filtered.json()
    assert f_body["pagination"]["total"] >= 2
    for item in f_body["items"]:
        assert item["status"] == "Escalated"
        assert item["priority"] == "Critical"

    # Invalid pagination parameter returns 422
    bad_page = client.get("/api/tickets?page=0")
    assert bad_page.status_code == 422


def test_get_ticket_detail_includes_context_links_threads_and_audit(client: TestClient) -> None:
    response = client.get("/api/tickets/TBO-78421")
    assert response.status_code == 200
    data = response.json()

    assert data["id"] == "TBO-78421"
    assert data["agency"]["id"] == "AGN-101"
    assert data["customer"]["id"] == "CUST-1001"
    assert data["owner"]["id"] == "AGT-SARAH"
    assert data["booking"]["id"] == "TBOH-88421"
    assert len(data["booking"]["payments"]) == 2
    assert len(data["booking"]["cancellations"]) == 1

    # Related historical tickets linked via parent/booking/customer+intent
    related_ids = {t["id"] for t in data["related_tickets"]}
    assert "TBO-77102" in related_ids
    assert "TBO-77890" in related_ids

    # Main thread has both external and internal messages (excluding side-thread messages)
    main_visibilities = {m["visibility"] for m in data["messages"]}
    assert main_visibilities == {"external", "internal"}
    assert all(m["side_thread_id"] is None for m in data["messages"])

    # Supplier side thread has explicit recipients and supplier messages
    assert len(data["side_threads"]) == 1
    side_thread = data["side_threads"][0]
    assert side_thread["id"] == "ST-78421"
    assert len(side_thread["recipients"]) == 2
    assert len(side_thread["messages"]) == 2

    # Audit trail & routing decision history present
    assert len(data["timeline_events"]) >= 3
    assert len(data["routing_decisions"]) >= 1


def test_get_ticket_not_found(client: TestClient) -> None:
    response = client.get("/api/tickets/TBO-UNKNOWN-999")
    assert response.status_code == 404
    assert "not found" in response.json()["detail"].lower()


def test_get_booking_detail_and_duplicate_payment_scenario(client: TestClient) -> None:
    response = client.get("/api/bookings/TBOH-91016")
    assert response.status_code == 200
    data = response.json()

    assert data["id"] == "TBOH-91016"
    assert data["agency"]["id"] == "AGN-103"
    assert data["customer"]["id"] == "CUST-1006"
    assert data["supplier"]["id"] == "SUP-106"
    assert len(data["payments"]) == 2
    assert any(p["is_duplicate"] is True for p in data["payments"])
    assert any(t["id"] == "TBO-78442" for t in data["tickets"])


def test_get_booking_not_found(client: TestClient) -> None:
    response = client.get("/api/bookings/TBOH-999999")
    assert response.status_code == 404


def test_get_customer_detail_and_not_found(client: TestClient) -> None:
    response = client.get("/api/customers/CUST-1001")
    assert response.status_code == 200
    data = response.json()

    assert data["id"] == "CUST-1001"
    assert data["full_name"] == "Tariq Al-Mansoor"
    assert data["agency"]["id"] == "AGN-101"
    assert len(data["bookings"]) >= 3
    assert len(data["tickets"]) >= 4

    missing = client.get("/api/customers/CUST-DOES-NOT-EXIST")
    assert missing.status_code == 404
